---
title: Cách viết bài trên blog này
date: 2026-12-17
lang: vi
description: Bản nháp minh hoạ các kiểu định dạng một bài viết có thể dùng. Chỉ hiện khi chạy npm run dev.
tags: [meta]
translation: how-posts-work
draft: true
---

Mỗi bài viết là một tệp Markdown trong thư mục `posts/`. Tên tệp trở thành địa chỉ của bài, nên `posts/cach-viet-bai.md` nằm ở `/blog/cach-viet-bai/`. Bài này là **bản nháp**: nó chỉ hiện khi chạy `npm run dev` và không lên trang thật.

## Tiêu đề

Dùng `##` cho từng phần và `###` cho mục nhỏ hơn. Mỗi tiêu đề có một liên kết neo, như [liên kết này](#tieu-de).

### Danh sách

- Danh sách thường có dấu đầu dòng màu đỏ.
- Danh sách lồng nhau cũng được:
  - thụt vào một cấp

## Mã nguồn

Mã trong dòng trông như `npm run dev`. Khối mã được tô màu lúc build:

```ts
const chao = (ten: string) => `Xin chào, ${ten}!`;
```

> Trích dẫn nằm trên một đường kẻ đỏ và in nghiêng: Tiếng Việt có đủ dấu, ắ ằ ẳ ẵ ặ, ế ề ể ễ ệ, ố ồ ổ ỗ ộ, ứ ừ ử ữ ự.
