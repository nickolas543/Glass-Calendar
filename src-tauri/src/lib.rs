#[cfg(windows)]
mod avisos;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let app = tauri::Builder::default();
  #[cfg(not(windows))]
  app.run(tauri::generate_context!()).expect("no se pudo abrir Glass Calendar");

  #[cfg(windows)]
  {
    use tauri::{Manager, RunEvent};
    let mut context = tauri::generate_context!();
    let alerts = avisos::Alerts::load(&context.config().identifier);
    // La abrió Windows al encender la PC: solo avisa, sin mostrar la ventana.
    if alerts.stay() && std::env::args().any(|a| a == avisos::QUIET) { context.config_mut().app.windows[0].create = false }
    app
      // Dos ventanas a la vez guardarían encima la una de la otra: la segunda solo trae al frente la primera.
      .plugin(tauri_plugin_single_instance::init(|app, args, _| if !args.iter().any(|a| a == avisos::QUIET) { avisos::open(app) }))
      .manage(alerts)
      .invoke_handler(tauri::generate_handler![avisos::remind, avisos::stays, avisos::set_stays, avisos::try_alert])
      .setup(|app| Ok(avisos::start(app.handle())?))
      .build(context).expect("no se pudo abrir Glass Calendar")
      .run(|app, event| if let RunEvent::ExitRequested { code: None, api, .. } = event {
        // Se cerró la ventana, no la app: sigue junto al reloj.
        if app.state::<avisos::Alerts>().stay() { api.prevent_exit() }
      });
  }
}
