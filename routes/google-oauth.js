const router = require("express").Router();
const { OAuth2Client } = require("google-auth-library");
const jwt = require("jsonwebtoken");
const User = require("../models").user;

// 用你的 Google Client ID 建立 client
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// 測試用：看有沒有進到這個 router
router.use((req, res, next) => {
  console.log("正在接收一個跟 Google OAuth 有關的請求");
  next();
});

// POST /api/auth/google
router.post("/google", async (req, res) => {
  const { credential } = req.body;

  if (!credential) {
    return res.status(400).json({ message: "缺少 Google credential" });
  }

  try {
    // 1. 驗證 Google 給的 ID Token
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload(); // 這裡會有 email / name / picture / sub 等等
    // console.log("Google payload:", payload);

    const email = payload.email;
    const name =
      payload.name ||
      payload.given_name ||
      payload.family_name ||
      "Google User";

    if (!email) {
      return res.status(400).json({ message: "Google 回傳資料缺少 email" });
    }

    // 2. 用 email 找資料庫中的使用者
    let user = await User.findOne({ email }).exec();

    // 3. 如果沒有這個 user，就幫他建立一個新帳號
    if (!user) {
      // 產生一個隨機密碼，僅供 DB 儲存用（使用者其實不會拿它來登入）
      const randomPassword = Math.random().toString(36).slice(-12);

      user = new User({
        username: name, // 用 Google 的 name 當 username
        email: email,
        password: randomPassword, // 會被 userSchema.pre("save") 自動 hash
        role: "student", // 預設 Google 使用者都是 student
      });

      await user.save();
    }

    // 4. 跟 /login 一樣，簽發 JWT
    const tokenObject = { _id: user._id, email: user.email };
    const token = jwt.sign(tokenObject, process.env.PASSPORT_SECRET);

    // 5. 回傳格式盡量跟 /login 一樣，外加 googlePayload 方便你檢查
    return res.json({
      message: "成功登入",
      token: "JWT " + token,
      user: user,
      googlePayload: payload, // 方便你先看 Google 回了什麼，用完可以移除
    });
  } catch (err) {
    console.error("Google token verify error:", err);
    return res.status(401).json({ message: "Google 登入驗證失敗" });
  }
});

module.exports = router;
