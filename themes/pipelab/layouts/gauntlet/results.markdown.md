{{- /* Text version of the results page: the published record, without the browser script. */ -}}
# {{ .Title }}

{{- with .OutputFormats.Get "html" }}
Canonical URL: {{ .Permalink }}
{{- end }}
{{- with (partial "fact-text.html" .Description) }}
Description: {{ . }}
{{- end }}

{{ partial "bench-published-result.html" . }}

The web page also lists every failed case and the score for each category. Those come from the record linked above.

- [About the benchmark and how to run it](/gauntlet/)
- [Publish your own result](/gauntlet/submit/)
