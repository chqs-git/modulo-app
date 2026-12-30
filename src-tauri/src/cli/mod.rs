mod arguments;
mod content;
mod edit;
mod look;
mod place;
pub mod plugins;
mod target;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tool_tests;
mod wait;

use std::env;
use std::process::ExitCode;

use crate::herdr::{Client, Error};
use arguments::Arguments;

const HELP: &str = include_str!("help.txt");

pub struct Context {
    pub client: Client,
    pub caller: Option<String>,
}

pub fn run(arguments: &[String]) -> ExitCode {
    let context = Context {
        client: Client::default(),
        caller: env::var("HC_TERMINAL_ID").ok(),
    };
    finish(answer(&context, arguments))
}

fn finish(answer: Result<String, Error>) -> ExitCode {
    match answer {
        Ok(text) => {
            if !text.is_empty() {
                println!("{text}");
            }
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("modulo: {}", error.message);
            ExitCode::FAILURE
        }
    }
}

fn answer(context: &Context, arguments: &[String]) -> Result<String, Error> {
    let Some((verb, rest)) = arguments.split_first() else {
        return Ok(HELP.trim_end().into());
    };
    let wants_help = |argument: &String| argument == "--help" || argument == "-h";
    if verb == "help" || arguments.iter().any(wants_help) {
        return Ok(HELP.trim_end().into());
    }
    let mut arguments = Arguments::read(rest)?;
    match verb.as_str() {
        "open" => edit::open(context, &mut arguments),
        "update" => edit::update(context, &mut arguments),
        "move" => edit::relocate(context, &mut arguments),
        "focus" => edit::focus(context, &mut arguments),
        "close" => edit::close(context, &mut arguments),
        "read" => look::read(context, &mut arguments),
        "list" => look::list(context, &mut arguments),
        "wait" => wait::wait(context, &mut arguments),
        _ => Err(usage(format!("there is no command “{verb}”"))),
    }
}

fn usage(problem: impl Into<String>) -> Error {
    let problem = problem.into();
    Error::new("usage", format!("{problem}. See: modulo pane --help"))
}
