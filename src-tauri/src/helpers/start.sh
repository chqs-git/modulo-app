folder=$1
program=$2
shift 2
# A new pipe for every run, since a process left over from the one before may still read the old one.
rm -f "$folder/input.new"
mkfifo "$folder/input.new" && mv -f "$folder/input.new" "$folder/input" || exit 1
# Opened for writing too, so it never ends for the helper.
exec 0<>"$folder/input"
# Starts with a new line, since the run before may have been cut off in the middle of one.
printf '\n#start %s\n' $$ >>"$folder/output.jsonl"
echo $$ >"$folder/pid"
exec "$program" "$@" >>"$folder/output.jsonl"
