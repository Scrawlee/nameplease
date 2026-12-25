package nameplease

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"
)

// The names and the answers shared by the packages of every language.
func read(t *testing.T, file string, into any) {
	t.Helper()
	path := "../fixtures/" + file
	if other := os.Getenv("NAMEPLEASE_CASES"); other != "" && file == "cases.json" {
		path = other
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		t.Skip("the shared files are only in the repository")
	}
	if err == nil {
		err = json.Unmarshal(data, into)
	}
	if err != nil {
		t.Fatal(err)
	}
}

func refusal(err error) Refusal {
	var r *Refusal
	if errors.As(err, &r) {
		return *r
	}
	return Refusal{}
}

func TestNamesPeopleHave(t *testing.T) {
	var names struct {
		Valid   []string
		Refused []struct{ Name, Reason, Suggestion string }
	}
	read(t, "names.json", &names)
	for _, name := range names.Valid {
		stored, err := Check(name, nil)
		if err != nil {
			t.Errorf("%s: %v", name, err)
		}
		if clean, _ := Clean(name, nil); clean != stored {
			t.Errorf("%s: cleaned to %q", name, clean)
		}
	}
	for _, c := range names.Refused {
		_, err := Check(c.Name, nil)
		if r := refusal(err); string(r.Reason) != c.Reason || r.Suggestion != c.Suggestion {
			t.Errorf("%+q: %+v, want %+v", c.Name, r, c)
		}
	}
}

func TestSameAnswersAsTheOtherLanguages(t *testing.T) {
	var cases []struct {
		Input   string
		Options struct {
			Min, Max int
			Digits   *bool
			Allow    string
			Scripts  []string
		}
		Name, Reason, Char, Clean *string
	}
	read(t, "cases.json", &cases)
	scripts := map[string]Script{
		"Latin": Latin, "Cyrillic": Cyrillic, "Arabic": Arabic, "Han": Han, "Hiragana": Hiragana,
		"Katakana": Katakana, "Thai": Thai, "Devanagari": Devanagari, "Hangul": Hangul, "Hebrew": Hebrew,
	}
	or := func(s *string) string {
		if s == nil {
			return ""
		}
		return *s
	}
	for _, c := range cases {
		o := &Options{Min: c.Options.Min, Max: c.Options.Max, Allow: c.Options.Allow, NoDigits: c.Options.Digits != nil}
		for _, s := range c.Options.Scripts {
			o.Scripts = append(o.Scripts, scripts[s])
		}
		name, err := Check(c.Input, o)
		r := refusal(err)
		char := ""
		if r.Char != 0 || or(c.Char) == "\x00" {
			char = string(r.Char)
		}
		clean, ok := Clean(c.Input, o)
		got := fmt.Sprintf("%+q %s %+q %+q %t", name, r.Reason, char, clean, ok)
		want := fmt.Sprintf("%+q %s %+q %+q %t", or(c.Name), or(c.Reason), or(c.Char), or(c.Clean), c.Clean != nil)
		if got != want {
			t.Fatalf("%+q %+v\n got %s\nwant %s", c.Input, *o, got, want)
		}
		if again, err := Check(clean, o); ok && (err != nil || again != clean) {
			t.Fatalf("%+q was cleaned to %+q, which is refused: %v", c.Input, clean, err)
		}
	}
}

func TestHostileInput(t *testing.T) {
	start := time.Now()
	for _, name := range []string{"a" + strings.Repeat("\u0301", 1e6), strings.Repeat("😀", 1e5), strings.Repeat("Pа ", 400), "\xff\xfe"} {
		if Valid(name, nil) {
			t.Errorf("%.20q is valid", name)
		}
		Clean(name, nil)
	}
	if time.Since(start) > 5*time.Second {
		t.Error("too slow")
	}
}
