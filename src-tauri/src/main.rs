use tauri::{App, Builder, Runtime};

fn build<R: Runtime>(builder: Builder<R>) -> tauri::Result<App<R>> {
    builder.build(tauri::generate_context!())
}

fn main() {
    build(Builder::default())
        .expect("modulo failed to start")
        .run(|_, _| {});
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::test::mock_builder;

    #[test]
    fn opens_one_main_window_at_start() {
        let app = build(mock_builder()).unwrap();

        let [window] = app.config().app.windows.as_slice() else {
            panic!("expected exactly one window");
        };

        assert_eq!(window.label, "main");
        assert!(window.create);
    }

    #[test]
    fn ships_the_page() {
        let app = build(mock_builder()).unwrap();

        assert!(app.asset_resolver().get("index.html".into()).is_some());
    }
}
