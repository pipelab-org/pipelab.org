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

{{ len $inventory.capabilities }} operator-visible capabilities. [Product manifest](https://github.com/pipelab-org/pipelock/blob/{{ $source.commit }}/docs/security/capability-manifest.json) at commit `{{ substr $source.commit 0 8 }}`, v{{ $release }} {{ if eq $source.status "release" }}release source{{ else }}release target{{ end }}.
{{ if ne $source.status "release" }}
Previewing the v{{ $release }} capability manifest. Publication waits for the matching site version.
{{ end }}
Available with each offering: Community {{ $inventory.tier_counts.free }}, Pro {{ $inventory.tier_counts.pro }}, Enterprise {{ $inventory.tier_counts.enterprise }}, Assess {{ $inventory.tier_counts.assess }}.
{{ range partial "capability-directory-groups.html" . }}
## {{ .title }}

{{ .description }}
{{ range where $inventory.capabilities "group" .id }}
### [{{ .name }}]({{ .detail.path }})

{{ .summary }}

- Capability: `{{ .id }}`
- Tier: {{ .tier }}
- {{ if eq .operator_entry_point.kind "command" }}Command{{ else }}Configuration key{{ end }}: `{{ .operator_entry_point.value }}`
{{- with .availability }}
- Deployment boundary: {{ .qualifier }}
{{- end }}
{{ end }}
{{- end }}

Community includes the scanner, MCP proxy, receipts, containment, and one default profile. Pro adds named profiles and operator controls.

[Install Pipelock](/install/) or [compare tiers](/pricing/).
