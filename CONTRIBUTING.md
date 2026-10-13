# 브랜치 사용 규칙

이 저장소는 GitHub 요금제 제한으로 브랜치 보호 기능을 쓸 수 없습니다.
아래 규칙은 시스템이 막아주지 않으므로 **모두가 직접 지켜야 합니다.**

## 1. 각자 자기 브랜치에서만 작업

| 브랜치 | 담당자 |
|---|---|
| `kikikim378` | kikikim378 |
| `wlgusdl522` | wlgusdl522 |
| `yyk6113-del` | yyk6113-del |
| `lcy-gith` | lcy-gith |
| `alswjdear-design` | alswjdear-design |
| `toktok2-dot` | toktok2-dot (관리자) |
| `sjzzang85` | sjzzang85 |
| `jaejoonglee97-cyber` | jaejoonglee97-cyber |

- 자기 아이디와 같은 이름의 브랜치에만 push 합니다.
- **다른 사람의 브랜치에는 push 하지 않습니다.**

## 2. `master`에는 직접 push 금지

- `master`는 공용 브랜치입니다. 직접 push 하지 않습니다.
- 작업 내용은 **Pull Request(PR)** 로 올리고, 관리자(toktok2-dot)가 확인 후 병합합니다.

## 3. 작업 순서

```bash
# 처음 한 번
git clone https://github.com/toktok2-dot/smp08
cd smp08
git checkout <내 아이디>

# 작업 시작 전: 최신 master 내용 가져오기
git pull origin master

# 작업 후
git add .
git commit -m "작업 내용 설명"
git push origin <내 아이디>
```

그다음 GitHub 웹에서 `<내 아이디>` → `master` 로 Pull Request를 만듭니다.

## 4. 주의 사항

- `git push --force` 는 사용하지 않습니다.
- 실수로 다른 브랜치나 `master`에 push 했다면 바로 관리자에게 알려주세요.
- 커밋 메시지는 무엇을 했는지 알 수 있게 작성합니다.
