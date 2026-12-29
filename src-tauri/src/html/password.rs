// The frame checks again while the page runs, for fields that a script adds.
pub fn has_password_field(html: &str) -> bool {
    let html = html.to_ascii_lowercase();
    html.split("<input").skip(1).any(asks_for_password)
}

fn asks_for_password(after_name: &str) -> bool {
    let mut rest = after_name;
    while let Some(at) = rest.find(['>', '=']) {
        let name = rest[..at].trim_end().rsplit(is_separator).next();
        if rest[at..].starts_with('>') {
            return false;
        }
        let Value { text, after } = read_value(rest[at + 1..].trim_start());
        if name == Some("type") && text.trim() == "password" {
            return true;
        }
        rest = after;
    }
    false
}

struct Value<'a> {
    text: &'a str,
    after: &'a str,
}

fn read_value(from: &str) -> Value<'_> {
    for quote in ['"', '\''] {
        if let Some(quoted) = from.strip_prefix(quote) {
            let (text, after) = quoted.split_once(quote).unwrap_or((quoted, ""));
            return Value { text, after };
        }
    }
    let end = from.find(|next: char| next.is_whitespace() || next == '>');
    let (text, after) = from.split_at(end.unwrap_or(from.len()));
    Value { text, after }
}

fn is_separator(character: char) -> bool {
    character.is_whitespace() || matches!(character, '"' | '\'' | '/')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_fields_are_found_however_they_are_written() {
        for html in [
            r#"<input type="password">"#,
            "<INPUT name=a TYPE = Password>",
            "<input\n  placeholder='a > b' type=password >",
            "<form><input name=a><input required type='password' name=b></form>",
        ] {
            assert!(has_password_field(html), "{html}");
        }
    }

    #[test]
    fn other_mentions_of_passwords_are_fine() {
        for html in [
            r#"<input type="text" placeholder="type=password">"#,
            "<style>input[type=password] { color: red }</style><input name=a>",
            r#"<input data-type="password">"#,
            "<input type=text> type=password",
            "<p>password</p>",
        ] {
            assert!(!has_password_field(html), "{html}");
        }
    }
}
