const env = (name: string) => Deno.env.get(name) || "";
const base = env("SUPABASE_URL"), service = env("SUPABASE_SERVICE_ROLE_KEY");
const cors = {
  "Access-Control-Allow-Origin": env("READORA_ORIGIN") ||
    "https://hlbphucc.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
};
const result = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { ...cors, "Cache-Control": "no-store" },
  });
const uuid = (s: unknown) =>
  typeof s === "string" &&
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
async function db(path: string, data?: unknown, method = "POST") {
  const res = await fetch(base + "/rest/v1/" + path, {
    method: data ? method : "GET",
    headers: {
      apikey: service,
      Authorization: "Bearer " + service,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("db");
  return res.json();
}
function credentials() {
  return {
    key: (env("CLOUDINARY_UPLOAD_KEY") || env("CLOUDINARY_API_KEY")).trim(),
    secret: (env("CLOUDINARY_UPLOAD_SECRET") || env("CLOUDINARY_API_SECRET"))
      .trim(),
  };
}
async function upload(req: Request, owner: string) {
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.length > 10000000) {
    return result("Ảnh vượt giới hạn 10 MB.", 400);
  }
  const prefix = (n: number, len: number) =>
    String.fromCharCode(...bytes.slice(n, n + len));
  const jpg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const png = bytes[0] === 137 && prefix(1, 3) === "PNG";
  const webp = prefix(0, 4) === "RIFF" && prefix(8, 4) === "WEBP";
  if (!jpg && !png && !webp) return result("Chỉ nhận JPG, PNG, WebP.", 400);
  const today = new Date().toISOString().slice(0, 10);
  const used = await db(
    "readora_images?select=bytes&owner=eq." + owner + "&created_at=gte." +
      today + "&limit=500",
  );
  if (
    used.length >= 500 ||
    used.reduce(
        (s: number, i: { bytes: number }) => s + i.bytes,
        bytes.length,
      ) > 300000000
  ) {
    return result("Đã đạt hạn mức ngày.", 429);
  }
  const { key, secret } = credentials();
  if (!key || !secret) {
    console.warn("Readora upload configuration", {
      hasKey: !!key,
      hasSecret: !!secret,
    });
    return result("Chưa cấu hình quyền tải ảnh.", 503);
  }
  const id = crypto.randomUUID(), pid = "readora-creators/" + id;
  const fields = {
    allowed_formats: "jpg,jpeg,png,webp",
    asset_folder: "readora-creators",
    overwrite: "false",
    public_id: pid,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const canonical = Object.entries(fields).map(([k, v]) => k + "=" + v).join(
    "&",
  );
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical + secret),
  );
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append(
    "signature",
    Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0"))
      .join(""),
  );
  form.append("api_key", key);
  form.append(
    "file",
    new Blob([bytes]),
    jpg ? "page.jpg" : png ? "page.png" : "page.webp",
  );
  const up = await fetch(
    "https://api.cloudinary.com/v1_1/dnc8kvt6m/image/upload",
    { method: "POST", body: form },
  );
  if (!up.ok) {
    return result("Cloudinary chưa nhận được ảnh. Vui lòng thử lại.", 502);
  }
  const img = await up.json();
  if (
    img.public_id !== pid ||
    !img.secure_url?.startsWith(
      "https://res.cloudinary.com/dnc8kvt6m/image/upload/",
    )
  ) throw Error();
  await db("readora_images", {
    id,
    owner,
    url: img.secure_url,
    bytes: bytes.length,
  });
  return result({ id });
}
export async function handler(req: Request) {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const action = new URL(req.url).searchParams.get("action");
    if (req.method === "GET" && action === "catalog") {
      return result(await db("readora_catalog?order=title"));
    }
    if (req.method === "POST" && action === "register") {
      const { handle, password, name } = await req.json();
      if (
        typeof handle !== "string" || !/^[a-z][a-z0-9_]{3,29}$/.test(handle) ||
        typeof password !== "string" || password.length < 10 ||
        new TextEncoder().encode(password).length > 72 ||
        typeof name !== "string" || !name.trim() || name.length > 60
      ) {
        return result("Kiểm tra tên đăng nhập, tên nhóm và mật khẩu.", 400);
      }
      if (!await db("rpc/readora_signup_slot", {})) {
        return result("Quá nhiều lượt đăng ký. Vui lòng thử lại sau.", 429);
      }
      // Reserved, non-deliverable Auth identifier. Never claim ownership of a real mailbox.
      const created = await fetch(base + "/auth/v1/admin/users", {
        method: "POST",
        headers: {
          apikey: service,
          Authorization: "Bearer " + service,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: handle + "@accounts.readora.invalid",
          password,
          email_confirm: true,
          app_metadata: { handle },
          user_metadata: { name: name.trim() },
        }),
      });
      if (!created.ok) {
        return result("Không tạo được tài khoản. Hãy thử tên khác.", 409);
      }
      return result(true);
    }
    const auth = req.headers.get("Authorization");
    if (!auth || req.method !== "POST") return result("Cần đăng nhập.", 401);
    const check = await fetch(base + "/auth/v1/user", {
      headers: { apikey: service, Authorization: auth },
    });
    if (!check.ok) return result("Phiên đã hết hạn. Hãy đăng nhập lại.", 401);
    const user = await check.json();
    if (!uuid(user.id) || !user.email_confirmed_at) {
      return result("Hãy xác nhận email.", 403);
    }
    const profile = "readora_creators?id=eq." + user.id;
    let [me] = await db(profile);
    if (action === "admin") {
      if (me?.role !== "admin") return result("Chỉ quản trị viên có quyền truy cập.", 403);
      const { cmd, ...payload } = await req.json();
      if (cmd !== "list" && !uuid(payload.id)) return result("Mã không hợp lệ.", 400);
      try {
        return result(await db("rpc/readora_admin", { actor: user.id, cmd, payload }));
      } catch {
        return result("Không thể thực hiện. Hãy làm mới và kiểm tra tên truyện trùng.", 409);
      }
    }
    if (action === "me") {
      if (!me) {
        const name =
          String(user.user_metadata?.name || "Nhóm dịch").trim().slice(0, 60) ||
          "Nhóm dịch";
        [me] = await db("readora_creators", {
          id: user.id,
          name,
          handle: user.app_metadata?.handle || null,
        });
      }
      const mine = await db(
        "readora_series?select=id,title,hidden,readora_chapters(number,hidden)&owner=eq." + user.id,
      );
      const pending = me.role === "admin"
        ? await db("readora_creators?select=id,name,handle&role=eq.pending")
        : [];
      const { key, secret } = credentials();
      const missing = me.role === "admin"
        ? [
          !key && "CLOUDINARY_UPLOAD_KEY",
          !secret && "CLOUDINARY_UPLOAD_SECRET",
        ].filter(Boolean)
        : undefined;
      return result({ me, mine, pending, missing });
    }
    if (!me || !["creator", "admin"].includes(me.role)) {
      return result("Tài khoản chưa được duyệt.", 403);
    }
    if (action === "upload") return await upload(req, user.id);
    const data = await req.json();
    if (action === "approve" && me.role === "admin" && uuid(data.id)) {
      await db("readora_creators?role=eq.pending&id=eq." + data.id, {
        role: "creator",
      }, "PATCH");
      return result(true);
    }
    if (
      action === "publish" && Array.isArray(data.pages) &&
      data.pages.length > 0 && data.pages.length <= 150 &&
      data.pages.every(uuid) &&
      Number.isSafeInteger(data.chapter) && data.chapter > 0 &&
      data.chapter <= 999999 &&
      (data.story
        ? uuid(data.story)
        : uuid(data.cover) && typeof data.title === "string" &&
          data.title.trim().length > 0 && data.title.length <= 100)
    ) {
      const id = await db("rpc/readora_publish", {
        actor: user.id,
        existing_id: data.story || null,
        book_title: data.title || null,
        chapter_no: data.chapter,
        cover_id: data.cover || null,
        page_ids: data.pages,
      });
      return result({ id });
    }
    return result("Yêu cầu không hợp lệ.", 400);
  } catch {
    return result(
      "Không thể lưu. Kiểm tra quyền, tên truyện hoặc chương trùng.",
      409,
    );
  }
}
if (import.meta.main) Deno.serve(handler);
