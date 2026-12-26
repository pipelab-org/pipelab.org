{{- $html := .OutputFormats.Get "html" -}}
# {{ .Title }}

{{- with $html }}
Canonical URL: {{ .Permalink }}
{{- end }}
{{- with (partial "fact-text.html" .Description) }}
Description: {{ . }}
{{- end }}
{{- with .Params.subtitle }}
Subtitle: {{ . }}
{{- end }}
{{- /* Legal/utility pages may have lastmod for sitemap freshness without a meaningful publish date. */ -}}
{{- if and (not .Date.IsZero) (not .Params.suppress_published) }}
Published: {{ .Date.Format "2006-01-02" }}
{{- end }}
{{- if and (isset .Params "lastmod") (or .Params.suppress_published (ne (.Lastmod.Format "2006-01-02") (.Date.Format "2006-01-02"))) }}
Updated: {{ .Lastmod.Format "2006-01-02" }}
{{- end }}

{{ partial "blog-updates.html" (dict "page" . "format" "markdown") }}
{{ if eq .Layout "agent-firewall" }}
## Two requests, one blocked

[Replay the recorded block](/playground/replay/secret-exfil-url-blocked/) to inspect the signed decision for a test AWS access key ID in a URL.

## Try it on your machine

The Docker demo runs seven tests. The first uses a fake Anthropic API key. Docker may download the image first. The container runs without network access.

```bash
{{ replace site.Data.install.demo_command "VERSION" site.Params.pipelock_version }}
```

To make your own signed receipt, [get the Linux binary](/install/#binary) and follow the first receipt steps with curl. [All install options](/install/).
{{ end -}}
{{ .RenderShortcodes }}
{{- if and (eq .Section "compare") .Params.sources }}

## Sources checked

{{ range .Params.sources }}- [{{ .label }}]({{ .url }}){{ with .checked }} (checked {{ . }}){{ end }}
{{ end }}
Third-party product names and marks belong to their owners. PipeLab is not affiliated with, sponsored by, or endorsed by the makers of any product compared on this page. Descriptions of other products come from their own public materials on the dates listed above and reflect PipeLab's reading of them. Corrections: https://pipelab.org/contact/
{{- end }}
{{- with .Params.project_sections }}
{{ range . }}
## {{ .title }}

{{ range .columns }}{{ . | markdownify }}

{{ end }}{{ with .body }}{{ . | markdownify }}

{{ end }}{{ range .links }}- [{{ .label }}]({{ .href }})
{{ end }}
{{ end }}
{{- end }}
