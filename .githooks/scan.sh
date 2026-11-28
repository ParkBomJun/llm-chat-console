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
# 개인 금지 목록(.git/info/forbidden-patterns)을 검사에 쓸 수 있게 다듬는다.
# Windows 메모장으로 만든 파일도 받도록 맨 앞의 BOM, 줄 끝의 CR, 앞뒤 공백을
# 떼고, 빈 줄과 #으로 시작하는 줄을 뺀다. 목록의 내용은 출력하지 않는다.
# 만든 파일의 각 줄은 "목록에서의 줄 번호<탭>항목"이다. 줄 번호는 빈 줄과 주석을
# 포함해 센, 편집기에서 보이는 번호다.
# 돌려주는 값: 0 쓸 항목이 있다, 1 목록이 없거나 비어 있다, 2 읽을 수 없는 형식이다.
prepare_forbidden() {
  _list=$(git rev-parse --git-path info/forbidden-patterns)
  [ -f "$_list" ] || return 1
  # UTF-16으로 저장한 파일은 글자 사이에 NUL이 끼어 어떤 항목도 걸리지 않는다.
  # NUL을 뺐을 때 크기가 달라지면 그런 파일이다.
  if [ "$(wc -c < "$_list")" -ne "$(tr -d '\000' < "$_list" | wc -c)" ]; then
    return 2
  fi
  _bom=$(printf '\357\273\277')
  tr -d '\r' < "$_list" |
    LC_ALL=C sed -e "1s/^$_bom//" -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' |
    LC_ALL=C awk '$0 != "" && substr($0, 1, 1) != "#" { print NR "\t" $0 }' > "$1"
  [ -s "$1" ]
}

# report_forbidden <내용 파일> <위치 파일> <다듬은 목록>
# 목록의 항목을 하나씩 찾아, 걸린 위치와 그 항목이 목록의 몇 번째 줄인지 알린다.
# 항목은 정규식이 아니라 적은 그대로, 대소문자 구분 없이 찾는다. 걸린 문자열과
# 항목의 내용은 출력하지 않는다. 걸리면 1을 돌려준다.
report_forbidden() {
  _fstatus=0
  _tab=$(printf '\t')
  while IFS=$_tab read -r _line _entry; do
    [ -n "$_entry" ] || continue
    report_hits "$1" "$2" "개인 금지 목록에 있는 문자열(목록 ${_line}번째 줄)" \
      -i -F -e "$_entry" || _fstatus=1
  done < "$3"
  return $_fstatus
}

# scan_text <내용 파일> <위치 파일> <임시 폴더>
# 키 형태와 금지 목록을 검사한다. 하나라도 걸리면 1을 돌려준다.
scan_text() {
  _status=0
  report_hits "$1" "$2" "API 키 형태의 문자열" -E -e "$KEY_SHAPES" || _status=1
  prepare_forbidden "$3/forbidden"
  case $? in
    0)
      report_forbidden "$1" "$2" "$3/forbidden" || _status=1
      ;;
    2)
      # 검사할 수 없는 목록을 두고 통과시키지 않는다.
      echo "  개인 금지 목록을 읽을 수 없습니다. UTF-8로 다시 저장하세요 (npm run doctor로 확인)." >&2
      _status=1
      ;;
  esac
  return $_status
}
