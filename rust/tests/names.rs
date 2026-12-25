//! The names and the answers shared by the packages of every language.

use nameplease::{check_name, clean_name, is_valid_name, Options, Reason, Script};
use serde_json::Value;

/// `None` in the published crate, which does not hold the shared files.
fn read(file: &str) -> Option<Value> {
    let path = format!("{}/../fixtures/{file}", env!("CARGO_MANIFEST_DIR"));
    let path = std::env::var("NAMEPLEASE_CASES")
        .ok()
        .filter(|_| file == "cases.json")
        .unwrap_or(path);
    Some(serde_json::from_str(&std::fs::read_to_string(path).ok()?).unwrap())
}

#[test]
fn names_people_have() {
    let Some(names) = read("names.json") else {
        return;
    };
    let o = Options::default();
    for name in names["valid"].as_array().unwrap() {
        let name = name.as_str().unwrap();
        let stored = check_name(name, &o).unwrap_or_else(|e| panic!("{name}: {e}"));
        assert_eq!(clean_name(name, &o), Some(stored));
    }
    for case in names["refused"].as_array().unwrap() {
        let refusal = check_name(case["name"].as_str().unwrap(), &o).unwrap_err();
        assert_eq!(refusal.reason.as_str(), case["reason"], "{case}");
        assert_eq!(
            refusal.suggestion.as_deref(),
            case["suggestion"].as_str(),
            "{case}"
        );
    }
}

fn script(name: &str) -> Script {
    match name {
        "Latin" => Script::Latin,
        "Cyrillic" => Script::Cyrillic,
        "Arabic" => Script::Arabic,
        "Han" => Script::Han,
        "Hiragana" => Script::Hiragana,
        "Katakana" => Script::Katakana,
        "Thai" => Script::Thai,
        "Devanagari" => Script::Devanagari,
        "Hangul" => Script::Hangul,
        "Hebrew" => Script::Hebrew,
        _ => panic!("{name}"),
    }
}

#[test]
fn same_answers_as_the_other_languages() {
    let Some(cases) = read("cases.json") else {
        return;
    };
    for case in cases.as_array().unwrap() {
        let o = &case["options"];
        let scripts: Option<Vec<Script>> = o["scripts"].as_array().map(|all| {
            let names = all.iter().map(|s| s.as_str().unwrap());
            names.map(script).collect()
        });
        let options = Options {
            min: o["min"].as_u64().unwrap_or(1) as usize,
            max: o["max"].as_u64().unwrap_or(50) as usize,
            digits: o["digits"].as_bool().unwrap_or(true),
            allow: o["allow"].as_str().unwrap_or(""),
            scripts: scripts.as_deref(),
        };
        let input = case["input"].as_str().unwrap();
        let (name, reason, char) = match check_name(input, &options) {
            Ok(name) => (Some(name), None, None),
            Err(r) => (None, Some(r.reason.as_str()), r.char.map(String::from)),
        };
        assert_eq!(name.as_deref(), case["name"].as_str(), "{case}");
        assert_eq!(reason, case["reason"].as_str(), "{case}");
        assert_eq!(char.as_deref(), case["char"].as_str(), "{case}");
        let clean = clean_name(input, &options);
        assert_eq!(clean.as_deref(), case["clean"].as_str(), "{case}");
        if let Some(clean) = clean {
            assert_eq!(check_name(&clean, &options), Ok(clean));
        }
    }
}

#[test]
fn a_hostile_input_costs_nothing() {
    let start = std::time::Instant::now();
    let o = Options::default();
    for name in [
        format!("a{}", "\u{301}".repeat(1_000_000)),
        "😀".repeat(100_000),
        "Pа ".repeat(400),
    ] {
        assert!(!is_valid_name(&name, &o));
        clean_name(&name, &o);
    }
    assert_eq!(
        check_name(&"a".repeat(2000), &o).unwrap_err().reason,
        Reason::TooLong
    );
    assert!(start.elapsed().as_secs() < 5);
}
