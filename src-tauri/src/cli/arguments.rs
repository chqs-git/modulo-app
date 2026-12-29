use std::collections::BTreeMap;

use super::usage;
use crate::herdr::Error;

pub struct Arguments {
    target: Option<String>,
    options: BTreeMap<String, String>,
}

impl Arguments {
    pub fn read(given: &[String]) -> Result<Self, Error> {
        let mut arguments = Self {
            target: None,
            options: BTreeMap::new(),
        };
        let mut given = given.iter();
        while let Some(argument) = given.next() {
            if let Some(name) = argument.strip_prefix("--") {
                let value = given.next();
                let value = value.ok_or_else(|| usage(format!("--{name} needs a value")))?;
                let earlier = arguments.options.insert(name.into(), value.clone());
                if earlier.is_some() {
                    return Err(usage(format!("--{name} is given twice")));
                }
            } else if arguments.target.is_none() {
                arguments.target = Some(argument.clone());
            } else {
                return Err(usage(format!("“{argument}” is one too many")));
            }
        }
        Ok(arguments)
    }

    pub fn take(&mut self, option: &str) -> Option<String> {
        self.options.remove(option)
    }

    pub fn take_number(&mut self, option: &str) -> Result<Option<u32>, Error> {
        let parse = |value: String| {
            let number = value.parse();
            number.map_err(|_| usage(format!("--{option} needs a whole number")))
        };
        self.take(option).map(parse).transpose()
    }

    pub fn take_target(&mut self) -> Result<String, Error> {
        let target = self.target.take();
        target.ok_or_else(|| usage("this command needs the id of a pane"))
    }

    // Called once a command took what it knows, before it does anything.
    pub fn finish(&self) -> Result<(), Error> {
        if let Some(target) = &self.target {
            return Err(usage(format!("“{target}” is one too many")));
        }
        if let Some(option) = self.options.keys().next() {
            return Err(usage(format!("--{option} does not belong here")));
        }
        Ok(())
    }
}
