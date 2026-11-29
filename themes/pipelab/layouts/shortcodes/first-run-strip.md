{{- $mode := .Get "mode" | default "guide" -}}
{{- $methods := partial "install/methods.html" (dict) -}}
{{- $first := index $methods 0 -}}
{{- $trialUrl := "https://buy.polar.sh/polar_cl_ff23dTaTesK9RZrtU3nJqsjQJjRS3pFJCTRcR129P9L" -}}
{{- if eq $mode "compare" }}
**Evaluate Pipelock on your own traffic** — Install the Apache-2.0 core from source, or start the 30-day Pro trial (no card, no automatic charge) for multiple named agent profiles.
{{- else }}
**Run Pipelock locally** — Start with the pinned source build below, or pick Docker, Helm, Homebrew, or a signed release binary.
{{- end }}

```bash
{{ $first.command }}
```
{{- with $first.note }}

{{ . }}
{{- end }}

{{- if eq $mode "compare" }}
- [Try Pro free for 30 days]({{ $trialUrl }}) (no card, no automatic charge)
- [All install options](/install/)
- [Verify a public receipt](/learn/verify-a-receipt/)
{{- else }}
- [Install & client setup](/install/)
- [Try Pro free (30 days)](/pricing/#pro)
- [Verify a receipt](/learn/verify-a-receipt/)
{{- end }}
