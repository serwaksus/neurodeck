use tauri::{
    plugin::{Builder, TauriPlugin},
    Manager, Runtime,
};

pub use models::*;

#[cfg(not(target_os = "android"))]
mod desktop;
#[cfg(target_os = "android")]
mod mobile;

mod models;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[cfg(target_os = "android")]
    #[error(transparent)]
    PluginInvoke(#[from] tauri::plugin::mobile::PluginInvokeError),
}

pub type Result<T> = std::result::Result<T, Error>;

#[cfg(not(target_os = "android"))]
use desktop::NeuroDeck;
#[cfg(target_os = "android")]
use mobile::NeuroDeck;

pub trait NeuroDeckExt<R: Runtime> {
    fn neurodeck(&self) -> &NeuroDeck<R>;
}

impl<R: Runtime, T: Manager<R>> NeuroDeckExt<R> for T {
    fn neurodeck(&self) -> &NeuroDeck<R> {
        self.state::<NeuroDeck<R>>().inner()
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("neurodeck")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            let nd = mobile::init(app, api)?;
            #[cfg(not(target_os = "android"))]
            let nd = desktop::init(app, api)?;
            app.manage(nd);
            Ok(())
        })
        .build()
}
