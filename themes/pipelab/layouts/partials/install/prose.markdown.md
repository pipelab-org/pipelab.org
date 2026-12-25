{{- /* Install page prose uses inline HTML for code and links. Preserve both in Markdown. */ -}}
{{- . | replaceRE "<code>([^<]+)</code>" "`$1`" | replaceRE `<a href="([^"]+)">([^<]+?) &rarr;</a>` "[$2]($1)" | replaceRE `<a href="([^"]+)">([^<]+)</a>` "[$2]($1)" | htmlUnescape -}}
