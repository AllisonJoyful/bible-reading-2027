// Run from the repository root with go run auth-email/verify.go [old-magic.html old-signup.html].
package main

import (
	"bytes"
	"fmt"
	"html/template"
	"os"
	"os/exec"
	"strings"
)

func render(body, redirect string) string {
	t := template.Must(template.New("mail").Parse(body))
	var out bytes.Buffer
	err := t.Execute(&out, map[string]string{
		"RedirectTo": redirect, "Token": "01234567", "ConfirmationURL": "https://example.invalid/verify?value=demo&next=login",
		"Email": "reader@example.invalid", "SiteURL": "https://example.invalid/",
	})
	if err != nil {
		panic(err)
	}
	return out.String()
}

func main() {
	old := []string{
		"<h2>Magic link</h2>\n<p><a href=\"{{ .ConfirmationURL }}\">Log in</a></p>\n",
		"<h2>Confirm your signup</h2>\n<p><a href=\"{{ .ConfirmationURL }}\">Confirm your mail</a></p>",
	}
	if len(os.Args) > 1 {
		if len(os.Args) != 3 {
			panic("Supply both template files or neither")
		}
		for i, p := range os.Args[1:] {
			b, err := os.ReadFile(p)
			if err != nil {
				panic(err)
			}
			old[i] = string(b)
		}
	}
	const base = "https://allisonjoyful.github.io/"
	for _, body := range old {
		cmd := exec.Command("node", "auth-email/prepare.mjs")
		cmd.Stdin = strings.NewReader(body)
		buf, err := cmd.Output()
		if err != nil {
			panic(err)
		}
		wrapped := string(buf)
		for _, redirect := range []string{base + "joyful-bible-reading-plan/", "", "https://example.invalid/bible-reading-2027/", base + "bible-reading-2027/other", base + "bible-reading-2027/?test=1"} {
			if render(wrapped, redirect) != render(body, redirect) {
				panic("Fallback changed")
			}
		}
		msg := render(wrapped, base+"bible-reading-2027/")
		for _, want := range []string{"01234567", "Home Screen", "https://example.invalid/verify?value=demo&amp;next=login"} {
			if !strings.Contains(msg, want) {
				panic("Missing sign-in option")
			}
		}
	}
	fmt.Println("Both templates passed: 2027 code and link, unchanged 2026 and other fallbacks.")
}
