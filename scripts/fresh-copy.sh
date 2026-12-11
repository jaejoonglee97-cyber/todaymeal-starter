#!/usr/bin/env bash
# 오늘한끼 스타터 · 기록 없는 새 사본 만들기 (관리하는 사람용)
#
#   bash scripts/fresh-copy.sh ../todaymeal-public
#
# 지금 커밋된 파일만 새 폴더에 옮기고, 커밋 하나짜리 새 저장소로 만들어요.
# 옛 커밋 기록(예전 연결 정보, 기여자 메일 주소 등)은 따라가지 않아요.
# 인터넷에 올리지는 않아요. 마지막에 올리는 명령을 보여 줘요.
#
# 커밋에 남을 이름·메일은 지금 git 설정을 써요. 개인 메일이 남지 않게
# GitHub의 noreply 주소(예: 12345+id@users.noreply.github.com)를 쓰거나 아래처럼 정해 주세요.
#   AUTHOR_NAME="오늘한끼 스타터" AUTHOR_EMAIL="..." bash scripts/fresh-copy.sh ../todaymeal-public
set -euo pipefail

OUT="${1:-}"
VERSION="${VERSION:-v1.0.0}"
if [ -z "$OUT" ]; then echo "새 폴더 위치를 적어 주세요. 예) bash scripts/fresh-copy.sh ../todaymeal-public"; exit 1; fi
if [ -e "$OUT" ]; then echo "이미 있는 폴더예요: $OUT (비어 있는 새 위치를 적어 주세요)"; exit 1; fi

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
if [ -n "$(git status --porcelain)" ]; then echo "커밋하지 않은 변경이 있어요. 먼저 커밋하거나 되돌려 주세요."; exit 1; fi

# 1. 지금 커밋의 파일만 꺼내요 (.git 기록은 빼고)
mkdir -p "$OUT"
git archive --format=tar HEAD | tar -x -C "$OUT"

# 2. 올리면 안 되는 것이 없는지 한 번 더 봐요 (vendor/ 라이브러리는 빼고)
cd "$OUT"
bad=0
check() {  # check "설명" "정규식"
  local hits
  hits="$(grep -rInE "$2" --exclude-dir=vendor . | head -5 || true)"
  if [ -n "$hits" ]; then echo "멈춰요: $1"; echo "$hits"; bad=1; fi
}
check "secret 키"                 'sb_secret_[A-Za-z0-9]'
check "긴 JWT 키 (service_role 등)" 'eyJhbGciOi[A-Za-z0-9_-]{20,}'
check "주민등록번호 모양"           '\b[0-9]{6}-[1-4][0-9]{6}\b'
check "채워진 config.js"           "url: *'https://[a-z0-9]+\\.supabase\\.co'"
files="$(find . -path ./vendor -prune -o -type f \( -iname '*.xlsx' -o -iname '*.xls' -o -iname '*.csv' -o -iname '*.hwp' -o -iname '*.hwpx' \) -print)"
if [ -n "$files" ]; then echo "멈춰요: 엑셀·한글 원본 파일이 있어요"; echo "$files"; bad=1; fi
if [ "$bad" = 1 ]; then echo "위 내용을 지우고 커밋한 뒤 다시 해 주세요. ($OUT 폴더는 지워도 돼요)"; exit 1; fi

# 3. 커밋 하나짜리 새 저장소
git init -q -b main
NAME="${AUTHOR_NAME:-$(git -C "$ROOT" config user.name || true)}"
EMAIL="${AUTHOR_EMAIL:-$(git -C "$ROOT" config user.email || true)}"
git add -A
GIT_AUTHOR_NAME="$NAME" GIT_AUTHOR_EMAIL="$EMAIL" GIT_COMMITTER_NAME="$NAME" GIT_COMMITTER_EMAIL="$EMAIL" \
  git -c user.name="$NAME" -c user.email="$EMAIL" commit -q -m "오늘한끼 스타터 ${VERSION#v}"
git tag "$VERSION"

echo "다 만들었어요: $OUT"
echo "  파일 $(git ls-files | wc -l)개 · 커밋 1개 · 태그 $VERSION · 커밋한 사람 $NAME <$EMAIL>"
echo
echo "올리기 전에 확인해 주세요."
echo "  - 공개에 함께 동의했나요? (코드를 쓴 사람 모두, 필요하면 소속 기관)"
echo "  - GitHub에서 새 저장소를 비어 있는 채로 만들었나요? (README·LICENSE 없이)"
echo
echo "올리는 명령 (새 저장소 주소로 바꿔서):"
echo "  cd $OUT"
echo "  git remote add origin https://github.com/<단체 이름>/<저장소 이름>.git"
echo "  git push -u origin main --tags"
