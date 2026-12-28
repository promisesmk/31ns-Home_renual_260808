-- 기존 DB에 제품 구분을 넣음 (한 번만 실행 · 새 Worker 배포 직전).
--   npx wrangler d1 execute pcb3d --remote --file=migrations/2026-12-28-products.sql
-- 추가만 하므로 이전 Worker도 그대로 동작합니다. 예전 subscribers 표는 지우지 않습니다.
alter table requests add column product text not null default 'pcb3d';

create table if not exists update_subscribers (
  product     text not null,
  email       text not null,
  lang        text not null default 'ko',
  created_at  integer not null,
  request_id  text,
  primary key (product, email)
);
insert or ignore into update_subscribers (product, email, lang, created_at, request_id)
  select 'pcb3d', email, lang, created_at, request_id from subscribers;

-- PCB Viewer-Lite 0.2.0은 첫 공개 버전이라 '새 버전 안내' 대상이 아님(받은 사람에게 같은 버전 안내가 가지 않게).
insert or ignore into notices (tag, sent_at, recipients, failed)
  values ('viewer:v0.2.0', cast(strftime('%s', 'now') as integer) * 1000, 0, 0);
