//! Recordatorios en Windows. La pantalla (src/notify.ts) entrega la lista ya calculada; aquí se guarda y se avisa.
//! Con "avisar con la ventana cerrada", la ventana se cierra de verdad y solo queda esto, junto al reloj: casi no gasta.
use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, sync::Mutex, time::Duration};
use tauri::{
  AppHandle, Manager, State, WebviewWindowBuilder,
  menu::{Menu, MenuItem},
  tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_winrt_notification::Toast;
use windows_sys::Win32::System::{Registry::*, SystemInformation::GetLocalTime};

/// Con esto la abre Windows al encender la PC: sin ventana.
pub const QUIET: &str = "--fondo";
const NAME: &str = "Glass Calendar";

#[derive(Serialize, Deserialize, Clone)]
pub struct Alert { at: String, until: String, title: String, body: String }

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Saved { stay: bool, last: String, plan: Vec<Alert> }

pub struct Alerts { file: PathBuf, saved: Mutex<Saved> }

impl Alerts {
  pub fn load(identifier: &str) -> Self {
    let file = PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default()).join(identifier).join("avisos.json");
    let mut saved: Saved = fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    // La primera vez se cuenta desde que se abre, para no saltarse lo que toque enseguida.
    if saved.last.is_empty() { saved.last = clock() }
    Self { file, saved: Mutex::new(saved) }
  }
  pub fn stay(&self) -> bool { self.saved.lock().unwrap().stay }

  fn change<T>(&self, f: impl FnOnce(&mut Saved) -> T) -> Result<T, String> {
    let mut saved = self.saved.lock().unwrap();
    let out = f(&mut saved);
    // Primero a un archivo aparte: si se apaga la PC a la mitad, no se pierde lo anterior.
    let draft = self.file.with_extension("tmp");
    fs::create_dir_all(self.file.parent().unwrap()).map_err(|e| e.to_string())?;
    fs::write(&draft, serde_json::to_vec(&*saved).unwrap()).and_then(|_| fs::rename(&draft, &self.file)).map_err(|e| e.to_string())?;
    Ok(out)
  }

  /// Lo que toca ahora y no se había avisado. Lo atrasado sale solo si todavía sirve (`until`).
  fn due(&self, now: &str) -> Vec<Alert> {
    let list = {
      let mut s = self.saved.lock().unwrap();
      // Si el reloj volvió atrás por un viaje, se cuenta desde ahora.
      if s.last.as_str() > now { s.last = now.into() }
      let list: Vec<Alert> = s.plan.iter().filter(|a| a.at > s.last && a.at.as_str() <= now && now <= a.until.as_str()).cloned().collect();
      s.last = now.into();
      list
    };
    if !list.is_empty() { let _ = self.change(|_| ()); }
    list
  }
}

/// Hora de reloj, escrita igual que en la pantalla: compararlas como texto es compararlas en el tiempo.
fn clock() -> String {
  let mut t = unsafe { std::mem::zeroed() };
  unsafe { GetLocalTime(&mut t) };
  format!("{:04}-{:02}-{:02}T{:02}:{:02}", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute)
}

fn show(app: &AppHandle, title: &str, body: &str) -> Result<(), String> {
  let back = app.clone();
  Toast::new(&app.config().identifier).title(title).text1(body)
    .on_activated(move |_| { open(&back); Ok(()) }).show().map_err(|e| e.to_string())
}

pub fn open(app: &AppHandle) {
  if let Some(w) = app.get_webview_window("main") {
    let _ = w.unminimize();
    let _ = w.set_focus();
    return;
  }
  // Windows se queda esperando si la ventana se crea dentro de un evento.
  let app = app.clone();
  std::thread::spawn(move || {
    if let Ok(w) = WebviewWindowBuilder::from_config(&app, &app.config().app.windows[0]).and_then(|b| b.build()) { let _ = w.set_focus(); }
  });
}

/// Abrir junto con Windows. El desinstalador ya borra esta entrada.
fn with_windows(on: bool) {
  let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
  let (key, name) = (wide(r"Software\Microsoft\Windows\CurrentVersion\Run"), wide(NAME));
  let Ok(exe) = std::env::current_exe() else { return };
  let run = wide(&format!("\"{}\" {QUIET}", exe.display()));
  unsafe {
    if on { RegSetKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), REG_SZ, run.as_ptr().cast(), (run.len() * 2) as u32); }
    else { RegDeleteKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr()); }
  }
}

fn tray(app: &AppHandle, on: bool) -> tauri::Result<()> {
  if !on { app.remove_tray_by_id("avisos"); return Ok(()) }
  if app.tray_by_id("avisos").is_some() { return Ok(()) }
  let menu = Menu::with_items(app, &[&MenuItem::with_id(app, "open", "Abrir Glass Calendar", true, None::<&str>)?, &MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?])?;
  let mut icon = TrayIconBuilder::with_id("avisos").tooltip(NAME).menu(&menu).show_menu_on_left_click(false)
    .on_menu_event(|app, e| if e.id() == "quit" { app.exit(0) } else { open(app) })
    .on_tray_icon_event(|tray, e| if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { open(tray.app_handle()) });
  if let Some(i) = app.default_window_icon() { icon = icon.icon(i.clone()) }
  icon.build(app).map(|_| ())
}

pub fn start(app: &AppHandle) -> tauri::Result<()> {
  if app.state::<Alerts>().stay() {
    with_windows(true);
    tray(app, true)?;
  }
  let app = app.clone();
  std::thread::spawn(move || loop {
    std::thread::sleep(Duration::from_secs(15));
    for a in app.state::<Alerts>().due(&clock()) { let _ = show(&app, &a.title, &a.body); }
  });
  Ok(())
}

#[tauri::command]
pub fn remind(alerts: State<Alerts>, plan: Vec<Alert>) -> Result<(), String> { alerts.change(|s| s.plan = plan) }

#[tauri::command]
pub fn stays(alerts: State<Alerts>) -> bool { alerts.stay() }

#[tauri::command]
pub fn set_stays(app: AppHandle, alerts: State<Alerts>, on: bool) -> Result<(), String> {
  alerts.change(|s| s.stay = on)?;
  with_windows(on);
  tray(&app, on).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn try_alert(app: AppHandle) -> Result<(), String> { show(&app, "Así te avisaré 💙", "Los recordatorios están funcionando.") }

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn avisa_una_vez_y_a_tiempo() {
    let alert = |at: &str, until: &str| Alert { at: at.into(), until: until.into(), title: at.into(), body: String::new() };
    let file = std::env::temp_dir().join(format!("glass-avisos-{}", std::process::id())).join("avisos.json");
    let a = Alerts { file: file.clone(), saved: Mutex::new(Saved { last: "2026-12-24T07:58".into(), ..Saved::default() }) };
    let due = |now: &str| a.due(now).into_iter().map(|x| x.at).collect::<Vec<_>>();
    a.change(|s| s.plan = vec![alert("2026-12-24T08:00", "2026-12-24T23:59"), alert("2026-12-24T08:50", "2026-12-24T09:00")]).unwrap();
    assert!(due("2026-12-24T07:59").is_empty());
    assert_eq!(due("2026-12-24T08:00"), ["2026-12-24T08:00"]);
    assert!(due("2026-12-24T08:00").is_empty(), "no se repite");
    // La PC durmió hasta después de la cita: ese aviso ya no sirve.
    assert!(due("2026-12-24T09:30").is_empty());
    // Viaje: el reloj vuelve atrás y no se repite nada de golpe.
    assert!(due("2026-12-24T07:00").is_empty());
    // Se abre otro día con lo guardado: el resumen de la mañana todavía sirve.
    a.change(|s| { s.last = "2026-12-23T22:00".into() }).unwrap();
    let again: Saved = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
    let b = Alerts { file: file.clone(), saved: Mutex::new(again) };
    assert_eq!(b.due("2026-12-24T09:30").len(), 1);
    fs::remove_dir_all(file.parent().unwrap()).unwrap();
    assert_eq!(clock().len(), 16);
  }
}
