{{- /* Text version of single.html, from the same release-pinned inventory. */ -}}
{{- $inventory := site.Data.pipelock_capabilities -}}
{{- $source := $inventory.source -}}
{{- $release := cond (eq $source.status "release") $source.release_version .Params.release_target -}}
# {{ .Title }}

{{- with .OutputFormats.Get "html" }}
Canonical URL: {{ .Permalink }}
{{- end }}
{{- with (partial "fact-text.html" .Description) }}
Description: {{ . }}
{{- end }}

{{ len $inventory.capabilities }} operator-visible capabilities, recorded in the [v{{ $release }} product manifest](https://github.com/pipelab-org/pipelock/blob/{{ $source.commit }}/docs/security/capability-manifest.json).
{{ range site.Data.pipelock_capability_families.families }}
## {{ .title }}

{{ .description }}
{{ range .capabilities }}
{{- range where $inventory.capabilities "id" . }}
### [{{ .name }}]({{ .detail.path }})

{{ .summary }}

- Tier: {{ .tier }}
- {{ if eq .operator_entry_point.kind "command" }}Command{{ else }}Configuration key{{ end }}: `{{ .operator_entry_point.value }}`
{{- with .availability }}
- Deployment boundary: {{ .qualifier }}
{{- end }}
{{ end }}
{{- end }}
{{- end }}
