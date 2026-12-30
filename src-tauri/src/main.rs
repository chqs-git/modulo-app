use std::env;
use std::process::ExitCode;

fn main() -> ExitCode {
    let arguments: Vec<String> = env::args().skip(1).collect();
    match arguments.split_first() {
        Some((first, rest)) if first == "pane" => modulo::cli::run(rest),
        Some((first, rest)) if first == "plugin" => modulo::cli::plugins::run(rest),
        _ => {
            modulo::run();
            ExitCode::SUCCESS
        }
    }
}
