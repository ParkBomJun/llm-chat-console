# pre-commit과 commit-msg가 함께 쓰는 검사. sh로 불러들여(.) 쓴다.
# 걸린 문자열 자체는 어디에도 출력하지 않고, 위치만 알린다.

# API 키 형태. 확장 정규식이며 대소문자를 구분한다.
#   Anthropic, OpenAI 계열, Google API 키, GitHub 토큰, AWS 액세스 키, 개인 키 블록
KEY_SHAPES='sk-ant-[A-Za-z0-9_-]{20,}|sk-(proj-)?[A-Za-z0-9]{32,}|AIza[0-9A-Za-z_-]{35}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----'

# report_hits <내용 파일> <위치 파일> <이유> <grep 인자...>
# 내용 파일의 n번째 줄이 걸리면 위치 파일의 n번째 줄을 보여 준다. 걸리면 1을 돌려준다.
report_hits() {
  _text=$1
  _where=$2
  _reason=$3
  shift 3
  _numbers=$(grep -n -a "$@" "$_text" 2>/dev/null | cut -d: -f1)
  [ -z "$_numbers" ] && return 0
  for _n in $_numbers; do
    printf '  %s: %s\n' "$_reason" "$(sed -n "${_n}p" "$_where")" >&2
  done
  return 1
}

# prepare_forbidden <만들 파일>
# 개인 금지 목록(.git/info/forbidden-patterns)에서 빈 줄과 # 줄, 줄 끝의 CR을 뺀다.
# 목록이 없거나 비어 있으면 1을 돌려준다. 목록의 내용은 출력하지 않는다.
prepare_forbidden() {
  _list=$(git rev-parse --git-path info/forbidden-patterns)
  [ -f "$_list" ] || return 1
  tr -d '\r' < "$_list" | grep -v -e '^[[:space:]]*$' -e '^#' > "$1"
  [ -s "$1" ]
}

# scan_text <내용 파일> <위치 파일> <임시 폴더>
# 키 형태와 금지 목록을 검사한다. 하나라도 걸리면 1을 돌려준다.
scan_text() {
  _status=0
  report_hits "$1" "$2" "API 키 형태의 문자열" -E -e "$KEY_SHAPES" || _status=1
  if prepare_forbidden "$3/forbidden"; then
    report_hits "$1" "$2" "개인 금지 목록에 있는 문자열" -i -F -f "$3/forbidden" || _status=1
  fi
  return $_status
}
