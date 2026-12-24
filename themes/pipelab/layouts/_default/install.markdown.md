{{- /* Text version of install.html. scripts/mirror-parity.mjs fails the site audit if a step or command on the HTML page is missing here. */ -}}
{{- $copy := site.Data.install.page -}}
{{- $version := site.Params.pipelock_version -}}
{{- $fence := "```" -}}
# {{ .Title }}

{{- with .OutputFormats.Get "html" }}
Canonical URL: {{ .Permalink }}
{{- end }}
{{- with (partial "fact-text.html" .Description) }}
Description: {{ . }}
{{- end }}
{{- with .Params.subtitle }}
Subtitle: {{ . }}
{{- end }}
{{- if isset .Params "lastmod" }}
Updated: {{ .Lastmod.Format "2006-01-02" }}
{{- end }}

Current release: [v{{ $version }}](https://github.com/pipelab-org/pipelock/releases/tag/v{{ $version }}). Apache-2.0 core; Enterprise features under ELv2. Signed releases with checksums and provenance. Fail-closed defaults on mediated paths.

## Install methods

### Binary

[Download v{{ $version }}](https://github.com/pipelab-org/pipelock/releases/tag/v{{ $version }}).

{{ partial "install/prose.markdown.md" (replace $copy.binary_assets "VERSION" $version) }}

{{ partial "install/prose.markdown.md" $copy.binary_instructions }}

{{ $fence }}bash
{{ replace $copy.binary_command "VERSION" $version }}
{{ $fence }}

{{ partial "install/prose.markdown.md" (replace $copy.binary_check "VERSION" $version) }}
{{ range (partial "install/methods.html" (dict)) }}
### {{ .label }}
{{ with .note }}
{{ . }}
{{ end }}
{{ $fence }}bash
{{ .command }}
{{ $fence }}
{{ if .local_binary }}
Then `{{ $copy.version_command }}` confirms the build.
{{ end }}
{{ end }}
## {{ $copy.runbook_title }}

{{ partial "install/prose.markdown.md" $copy.runbook_intro }}

### 1. {{ $copy.init_title }}

{{ $fence }}bash
{{ $copy.init_command }}
{{ $fence }}

{{ partial "install/prose.markdown.md" $copy.init_notes }}

{{ partial "install/prose.markdown.md" $copy.rerun_notes }}

### 2. {{ $copy.request_title }}

{{ partial "install/prose.markdown.md" $copy.request_start }}

{{ $fence }}bash
{{ $copy.run_command }}
{{ $fence }}

{{ $copy.request_fetch }}

{{ $fence }}bash
{{ $copy.fetch_command }}
{{ $fence }}

{{ partial "install/prose.markdown.md" $copy.request_finish }}

### 3. {{ $copy.verify_title }}

{{ $fence }}bash
{{ $copy.verify_command }}
{{ $fence }}

{{ partial "install/prose.markdown.md" $copy.verify_notes }}

### 4. {{ $copy.agent_title }}

{{ $fence }}bash
{{ $copy.claude_command }}
{{ $fence }}

{{ partial "install/prose.markdown.md" $copy.agent_notes }}

## Client guides

- [Claude Code](/learn/claude-code-security/)
- [Cursor](/learn/cursor-integration/)
- [Codex CLI](/learn/codex-cli-integration/)
- [MCP proxy](/learn/mcp-proxy/)

[Test the live demo](/playground/) or [verify public proof](/proof/).

Coordinating multiple agents with separate policies? [Try Pro free for 30 days (no card, no automatic charge)](/pricing/#pro).
