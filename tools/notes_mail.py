"""기술 노트 초안 메일: 승인 요청(Pull Request)에 들어온 글을 메일 한 통으로 보냅니다.

GitHub Actions(.github/workflows/notes-draft-mail.yml)에서만 실행합니다. 필요한 값(환경 변수):
  RESEND_API_KEY  저장소 비밀값(Secrets). 없으면 메일을 보내지 않고 끝냅니다
  MAIL_TO         받는 사람 (저장소 변수 NOTES_MAIL_TO, 없으면 nskim@31ns.kr)
  PR_URL, PR_TITLE, PR_BODY, BASE_REF, PR_NUMBER, HEAD_SHA  워크플로가 넣어 줌
  NOTES_APPROVE_SECRET  승인 버튼 서명(저장소 비밀값, Worker와 같은 값). 없으면 GitHub로 가는 버튼을 넣음
"""
import base64
import hashlib
import hmac
import html
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(__file__))
import build_notes as bn  # noqa: E402

key = os.environ.get('RESEND_API_KEY', '')
if not key and not os.environ.get('DRY_RUN'):
    print('::warning::RESEND_API_KEY 비밀값이 없어 메일을 보내지 않았습니다')
    sys.exit(0)
to = os.environ.get('MAIL_TO') or 'nskim@31ns.kr'
pr_url = os.environ['PR_URL']
base = os.environ.get('BASE_REF', 'main')
changed = subprocess.check_output(['git', 'diff', '--name-only', '--diff-filter=AM', f'origin/{base}...HEAD', '--', 'content/notes/'], text=True).split()
changed = [f for f in changed if f.endswith('.md')]
if not changed:
    print('바뀐 글이 없어 메일을 보내지 않았습니다'); sys.exit(0)

notes = [bn.parse(f) for f in changed]
# 휴대폰 어두운 화면에서는 메일 앱이 배경색과 글자색을 따로 바꿔, 채운 버튼의 글씨가 안 보일 수 있습니다.
# 그래서 배경을 칠하지 않고, 밝은 바탕과 어두운 바탕 모두에서 읽히는 중간 밝기 청록색으로 테두리와 글자만 넣습니다.
btn = ('display:inline-block;border:2px solid #178a8a;color:#178a8a;text-decoration:none;font-weight:700;'
       'padding:14px 28px;border-radius:999px;font-size:17px')

# 글만 들어 있는 요청이면 [승인하기](확인 화면 → 공개하기), 코드가 섞였으면 GitHub에서 승인.
# workers/pcb3d-api/src/index.js의 NOTE_FILES와 같은 규칙이어야 합니다.
APPROVABLE = re.compile(r'(content/notes/[\w.-]+\.md|notes/([\w-]+/)?index\.html|index\.html|sitemap\.xml|tools/notes_index\.json)', re.ASCII)
APPROVE_URL = 'https://pcb3d-api.31ns-tech.workers.dev/admin/notes-approve'
APPROVE_DAYS = 30
all_changed = subprocess.check_output(['git', '-c', 'core.quotepath=off', 'diff', '--name-only', f'origin/{base}...HEAD'], text=True).splitlines()
secret, pr, sha = (os.environ.get(k, '') for k in ('NOTES_APPROVE_SECRET', 'PR_NUMBER', 'HEAD_SHA'))
if secret and pr and sha and all(APPROVABLE.fullmatch(f) for f in all_changed):
    exp = int(time.time()) + APPROVE_DAYS * 86400
    sig = hmac.new(secret.encode(), f'notes-approve:{pr}:{sha}:{exp}'.encode(), hashlib.sha256).digest()
    sig = base64.urlsafe_b64encode(sig).decode().rstrip('=')
    action = (f'<p><a href="{APPROVE_URL}?pr={pr}&amp;sha={sha}&amp;exp={exp}&amp;t={sig}" style="{btn}">승인하기</a></p>'
              f'<p style="font-size:13px"><a href="{pr_url}" style="color:#178a8a">GitHub에서 고치기</a></p>')
    guide = (f'아래 글을 읽어 보시고, 괜찮으면 <b>승인하기</b>를 누른 뒤 열리는 화면에서 <b>공개하기</b>를 누르세요. 몇 분 안에 사이트에 공개됩니다.<br>'
             f'이 버튼은 {APPROVE_DAYS}일 동안 쓸 수 있습니다. 누구나 누를 수 있으니 이 메일을 다른 사람에게 전달하지 마세요.')
else:
    action = f'<p><a href="{pr_url}" style="{btn}">GitHub에서 확인 · 승인하기</a></p>'
    guide = '아래 글을 읽어 보시고, 괜찮으면 GitHub에서 <b>Merge pull request</b>, <b>Confirm merge</b>를 차례로 누르세요. 몇 분 안에 사이트에 공개됩니다.'
parts = []
for n in notes:
    body, _toc = bn.markdown(n['body'])
    body = body.replace('<table>', '<table style="border-collapse:collapse;width:100%;font-size:13px" border="1" cellpadding="8">')
    parts.append(f'''<div style="border:1px solid #e3e3ea;border-radius:14px;padding:24px;margin:20px 0">
<p style="margin:0 0 6px;color:#1c8585;font-weight:600;font-size:13px">{html.escape(n["category"])} · {n["date"]}</p>
<h2 style="margin:0 0 6px;font-size:22px;line-height:1.4">{html.escape(n["title"])}</h2>
{f'<p style="margin:0 0 10px;color:#6a6a73">{html.escape(n["subtitle"])}</p>' if n.get("subtitle") else ''}
<p style="margin:0 0 16px;color:#444">{html.escape(n["description"])}</p>
<div style="font-size:15px;line-height:1.85;color:#333">{body}</div></div>''')
pr_body = html.escape(os.environ.get('PR_BODY', '').strip())
mail = f'''<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:720px;margin:0 auto;color:#1d1d1f">
<p style="font-size:13px;color:#6a6a73;margin:0 0 4px">31ns.kr 기술 노트 · 공개 전 초안</p>
<h1 style="font-size:20px;margin:0 0 14px">새 글을 확인해 주세요 ({len(notes)}편)</h1>
<p style="margin:0 0 18px;line-height:1.7">{guide}<br>
고칠 곳은 GitHub 화면에서 댓글로 남기거나 직접 고치시면 됩니다. 승인하지 않으면 공개되지 않습니다.</p>
{action}
{f'<div style="background:#f5f5f7;border-radius:10px;padding:14px 16px;margin:18px 0;font-size:13px;white-space:pre-wrap;line-height:1.7">{pr_body}</div>' if pr_body else ''}
{''.join(parts)}
{action}
<p style="font-size:12px;color:#8a8a93;margin-top:24px">이 메일은 저장소의 자동 작업(notes-draft-mail)이 보냈습니다.</p></div>'''
subject = f'[기술 노트 초안] {notes[0]["title"]}' + (f' 외 {len(notes) - 1}편' if len(notes) > 1 else '')
if os.environ.get('DRY_RUN'):
    open(os.environ['DRY_RUN'], 'w', encoding='utf-8').write(f'<!-- {subject} -->' + mail); print('미리보기 저장:', subject); sys.exit(0)
req = urllib.request.Request('https://api.resend.com/emails', method='POST',
                             headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json', 'User-Agent': '31ns-notes-mail'},
                             data=json.dumps({'from': '31NS-Tech <noreply@31ns.kr>', 'to': [to], 'subject': subject, 'html': mail}).encode())
with urllib.request.urlopen(req, timeout=30) as r:
    print('메일 보냄:', r.status, subject)
