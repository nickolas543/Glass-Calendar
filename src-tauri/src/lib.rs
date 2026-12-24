#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let app = tauri::Builder::default();
  // Dos ventanas a la vez guardarían encima la una de la otra: la segunda solo trae al frente la primera.
  #[cfg(windows)]
  let app = app.plugin(tauri_plugin_single_instance::init(|app, _, _| {
    use tauri::Manager;
    if let Some(w) = app.get_webview_window("main") {
      let _ = w.unminimize();
      let _ = w.set_focus();
    }
  }));
  app.run(tauri::generate_context!()).expect("no se pudo abrir Glass Calendar");
}
