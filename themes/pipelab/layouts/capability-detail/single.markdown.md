{{- /* Text version of single.html, from the same release-pinned inventory. */ -}}
{{- $inventory := site.Data.pipelock_capabilities -}}
{{- $source := $inventory.source -}}
{{- $blob := printf "https://github.com/pipelab-org/pipelock/blob/%s" $source.commit -}}
{{- $matches := where $inventory.capabilities "id" .Params.capability -}}
{{- if ne (len $matches) 1 -}}
  {{- errorf "capability detail %q must resolve exactly once" .Params.capability -}}
{{- end -}}
{{- $capability := index $matches 0 -}}
{{- $entry := $capability.operator_entry_point -}}
{{- $release := cond (eq $source.status "release") $source.release_version (site.GetPage "/capabilities").Params.release_target -}}
# {{ $capability.name }}

{{- with .OutputFormats.Get "html" }}
Canonical URL: {{ .Permalink }}
{{- end }}

{{ $capability.summary }}

- Capability: `{{ $capability.id }}`
- Tier: {{ $capability.tier }}
- Source: [v{{ $release }} product manifest]({{ $blob }}/docs/security/capability-manifest.json)

## {{ if eq $entry.kind "command" }}Run the command{{ else }}Set the configuration key{{ end }}

`{{ $entry.value }}`

## Included tiers
{{ range $capability.access_tiers }}
- {{ if eq . "free" }}Community{{ else if eq . "pro" }}Pro{{ else if eq . "enterprise" }}Enterprise{{ else }}Assess{{ end }}
{{- end }}

{{ with $capability.availability }}Deployment boundary: {{ .qualifier }}{{ else }}The product manifest records no extra transport or platform qualifier for this capability.{{ end }}

## Pinned source

- Entry point: [{{ $entry.source.symbol }}]({{ $blob }}/{{ $entry.source.file }})
- Implementation: [{{ $capability.implementation.symbol }}]({{ $blob }}/{{ $capability.implementation.file }})
{{- with index site.Data.pipelock_capability_references.source_corrections $capability.id }}
- {{ .label }}: {{ .text }} [{{ .symbol }}]({{ $blob }}/{{ .path }})
{{- end }}

## Guides and references
{{ range index site.Data.pipelock_capability_references.capabilities $capability.id }}
- [{{ .label }}]({{ if eq .kind "source" }}{{ $blob }}/{{ end }}{{ .path }})
{{- end }}

[All capabilities](/capabilities/)
