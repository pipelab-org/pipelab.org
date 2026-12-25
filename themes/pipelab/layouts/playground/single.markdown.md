{{- /* Text version of a recorded replay, from the same manifest the page's script reads. */ -}}
{{- $dir := printf "/playground-replay/%s" .Params.scenario_id -}}
{{- $m := partial "playground-manifest.html" .Params.scenario_id -}}
{{- $fence := "```" -}}
# {{ .Title }}

{{- with .OutputFormats.Get "html" }}
Canonical URL: {{ .Permalink }}
{{- end }}
{{- with .Description }}
Description: {{ . }}
{{- end }}
{{- with .Params.subtitle }}
Subtitle: {{ . }}
{{- end }}
{{- if not .Date.IsZero }}
Published: {{ .Date.Format "2006-01-02" }}
{{- end }}

Recorded with Pipelock v{{ $m.pipelock_version }} on {{ time.Format "2006-01-02" $m.captured_at }}. Category: {{ $m.category }}. Decision: {{ $m.decisive_verdict }}{{ with $m.decisive_layer }}, by {{ template "replay-markdown-text" . }}{{ end }}.

## With Pipelock

{{ $m.with }}

## Without Pipelock

{{ $m.without }}
{{ with $m.redacted_shape }}
{{ template "replay-markdown-text" . }}
{{ end }}
## Recorded decisions

| Step | Verdict | Action | Layer | Target |
|---|---|---|---|---|
{{ range $m.receipts -}}
| {{ .chain_seq }} | {{ template "replay-markdown-text" .verdict }} | {{ template "replay-markdown-text" .action_type }} | {{ template "replay-markdown-text" (.layer | default "none") }} | {{ template "replay-markdown-text" (.target_redacted | default "none") }} |
{{ end }}
## Check it yourself

Download these into a folder named `packet`:

- [packet.json]({{ $dir }}/packet.json)
- [evidence.jsonl]({{ $dir }}/evidence.jsonl)
- [manifest.json]({{ $dir }}/manifest.json)
- [verifier.txt]({{ $dir }}/verifier.txt)
- [assurance.json]({{ $dir }}/assurance.json)
- [appraiser-trust.json](/playground-replay/appraiser-trust.json)

From the parent folder, run the verifier with the lab key published with this recording:

{{ $fence }}bash
{{ replace $m.verifier_command "audit-packet . " "audit-packet ./packet " 1 }}
{{ $fence }}

## Verification scope

A pass checks the packet against the supplied lab key. Trust in the signer requires a key you obtained independently.

{{ $m.completeness_note }}

[All recordings](/playground/replay/)

{{- define "replay-markdown-text" -}}
  {{- replaceRE `([\\\x60*_\[\]~!|<>&])` `\$1` (replaceRE `[\r\n]+` " " .) -}}
{{- end -}}
