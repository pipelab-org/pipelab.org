{{- /* Text version of the results page: the published record, without the browser script. */ -}}
# {{ .Title }}

{{- with .OutputFormats.Get "html" }}
Canonical URL: {{ .Permalink }}
{{- end }}
{{- with (partial "fact-text.html" .Description) }}
Description: {{ . }}
{{- end }}

{{ partial "bench-published-result.html" (dict "showDetailsLink" true) }}

With JavaScript, the results page lists failed cases and category scores from the published record.

- [About the benchmark and how to run it](/gauntlet/)
- [Publish a Pipelock result](/gauntlet/submit/)
