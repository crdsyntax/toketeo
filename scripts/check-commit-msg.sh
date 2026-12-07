#!/bin/sh
set -eu

file="$1"
subject=$(sed -n '1p' "$file")

case "$subject" in
  Merge*|Revert*|fixup!*|squash!*) exit 0 ;;
esac

pattern='^(feat|fix|chore|refactor|fixture|docs|test|perf|style|build|ci): [a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._-]*( .+)?$'

if printf '%s\n' "$subject" | grep -Eq "$pattern"; then
  exit 0
fi

printf 'Invalid commit subject: %s\n' "$subject" >&2
printf 'Expected: <type>: <module>/<description>\n' >&2
printf 'Types: feat, fix, chore, refactor, fixture, docs, test, perf, style, build, ci\n' >&2
exit 1
