"""The names and the answers shared by the packages of every language."""

import json
import os
import time
import unittest
from pathlib import Path

from nameplease import check_name, clean_name, is_valid_name

FIXTURES = Path(__file__).parents[2] / "fixtures"
CASES = Path(os.environ.get("NAMEPLEASE_CASES", FIXTURES / "cases.json"))


def read(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


class Names(unittest.TestCase):
    def test_names_people_have(self):
        names = read(FIXTURES / "names.json")
        for name in names["valid"]:
            result = check_name(name)
            self.assertTrue(result, (name, result))
            self.assertEqual(clean_name(name), result.name)
        for case in names["refused"]:
            result = check_name(case["name"])
            self.assertFalse(result)
            self.assertEqual(
                (result.reason, result.suggestion), (case["reason"], case["suggestion"]), case
            )

    def test_same_answers_as_the_other_languages(self):
        for case in read(CASES):
            result = check_name(case["input"], **case["options"])
            clean = clean_name(case["input"], **case["options"])
            self.assertEqual(
                (result.name, result.reason, result.char, clean),
                (case["name"], case["reason"], case["char"], case["clean"]),
                ascii(case),
            )
            if clean is not None:
                self.assertEqual(check_name(clean, **case["options"]).name, clean)

    def test_scripts_are_checked(self):
        with self.assertRaises(ValueError):
            check_name("Ana", scripts=["latin"])
        with self.assertRaises(TypeError):
            check_name("Ana", scripts="Latin")

    def test_a_hostile_input_costs_nothing(self):
        start = time.monotonic()
        for name in ["a" + "\u0301" * 1_000_000, "😀" * 100_000, "Pа " * 400, "\ud800" * 9]:
            self.assertFalse(is_valid_name(name))
            clean_name(name)
        self.assertLess(time.monotonic() - start, 10)


if __name__ == "__main__":
    unittest.main()
