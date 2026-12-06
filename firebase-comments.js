import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  addDoc,
  deleteField,
  serverTimestamp,
  onSnapshot,
  query,
  where,
  orderBy,
  limit
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAHGHqKJUEcOkA52JD2y80v6HsuT10a1xI",
  authDomain: "world-abdou.firebaseapp.com",
  projectId: "world-abdou",
  storageBucket: "world-abdou.firebasestorage.app",
  messagingSenderId: "487658327921",
  appId: "1:487658327921:web:297bf554b34aa6c64230d0",
  measurementId: "G-XWC7Z9GCKF"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const blockedTerms = [
  "سبام","محتوى إباحي","نشر عنف","إساءة","تحرش","سب وقذف","تهديد","رقم بطاقة",
  "كلمة سر","bot","spam","porn","sex","threat","hate","abuse","kill"
];

function escapeText(text) {
  const element = document.createElement("span");
  element.textContent = String(text);
  return element.innerHTML;
}

function normalizeText(text) {
  return text.normalize("NFKC").toLowerCase();
}

function validateComment(text) {
  const normalized = normalizeText(text);
  if (text.trim().length < 2) return "اكتب تعليقًا واضحًا.";
  if (text.length > 500) return "يجب ألا يتجاوز التعليق 500 حرف.";
  if (blockedTerms.some(term => normalized.includes(term))) {
    return "تم حظر التعليق لأنه يحتوي على كلمة أو طلب مخالف للقواعد.";
  }
  return "";
}

async function getLikeCount(articleId) {
  try {
    const snapshot = await getDoc(doc(db, "social_likes", articleId));
    return snapshot.exists() ? Number(snapshot.data().count || 0) : 0;
  } catch (error) {
    return 0;
  }
}

async function toggleLike(articleId, panel) {
  if (!auth.currentUser) {
    await signInWithPopup(auth, new GoogleAuthProvider());
  }
  const uid = auth.currentUser.uid;
  const likeRef = doc(db, "social_likes", articleId, "users", uid);
  const counterRef = doc(db, "social_likes", articleId);
  const likeSnapshot = await getDoc(likeRef);
  const counterSnapshot = await getDoc(counterRef);
  const currentCount = counterSnapshot.exists() ? Number(counterSnapshot.data().count || 0) : 0;

  if (likeSnapshot.exists()) {
    await deleteDoc(likeRef);
    await setDoc(counterRef, { count: Math.max(0, currentCount - 1) }, { merge: true });
  } else {
    await setDoc(likeRef, { uid, createdAt: serverTimestamp() });
    await setDoc(counterRef, { count: currentCount + 1 }, { merge: true });
  }
  await renderSocialPanel(articleId, panel);
}

async function submitComment(articleId, panel) {
  if (!auth.currentUser) {
    await signInWithPopup(auth, new GoogleAuthProvider());
  }
  const textarea = panel.querySelector(".firebase-comment-text");
  const status = panel.querySelector(".comment-status");
  const text = textarea.value.trim();
  const error = validateComment(text);
  if (error) {
    status.textContent = error;
    return;
  }

  await addDoc(collection(db, "social_comments"), {
    articleId,
    uid: auth.currentUser.uid,
    displayName: auth.currentUser.displayName || "مشارك",
    text,
    approved: true,
    createdAt: serverTimestamp()
  });
  textarea.value = "";
  status.textContent = "تم نشر التعليق بعد التصفية الآلية.";
}

async function deleteComment(commentId) {
  await deleteDoc(doc(db, "social_comments", commentId));
}

async function renderSocialPanel(articleId, panel) {
  panel.innerHTML = `
    <div class="firebase-social-head">
      <strong>التفاعل المجتمعي</strong>
      <button type="button" class="firebase-auth secondary">تسجيل الدخول Google</button>
    </div>
    <div>
      <button type="button" class="firebase-like">🤍 إعجاب</button>
      <span class="like-count">0 إعجاب</span>
    </div>
    <div class="comment-list">جارٍ تحميل التعليقات…</div>
    <form class="comment-form">
      <textarea class="firebase-comment-text" maxlength="500" placeholder="اكتب تعليقًا محترمًا..." required></textarea>
      <button type="submit">نشر التعليق</button>
      <div class="comment-status">التعليقات تنشر بعد تصفية الكلمات المخالفة آليا.</div>
    </form>
  `;

  const authButton = panel.querySelector(".firebase-auth");
  onAuthStateChanged(auth, user => {
    if (user) {
      authButton.textContent = "تسجيل الخروج";
      authButton.dataset.action = "logout";
    } else {
      authButton.textContent = "تسجيل الدخول Google";
      authButton.dataset.action = "login";
    }
  });
  authButton.addEventListener("click", async () => {
    if (auth.currentUser) await signOut(auth);
    else await signInWithPopup(auth, new GoogleAuthProvider());
  });

  const likeButton = panel.querySelector(".firebase-like");
  likeButton.addEventListener("click", async () => {
    try {
      await toggleLike(articleId, panel);
    } catch (error) {
      panel.querySelector(".comment-status").textContent = "تعذر التفاعل حاليا. فعّل تسجيل الدخول وقواعد Firestore.";
    }
  });

  const count = await getLikeCount(articleId);
  panel.querySelector(".like-count").textContent = `${count} إعجاب`;
  if (auth.currentUser) {
    const likeSnapshot = await getDoc(doc(db, "social_likes", articleId, "users", auth.currentUser.uid));
    if (likeSnapshot.exists()) likeButton.textContent = "❤️ أعجبني";
  }

  panel.querySelector(".comment-form").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      await submitComment(articleId, panel);
    } catch (error) {
      panel.querySelector(".comment-status").textContent = "تعذر نشر التعليق. تحقق من تسجيل الدخول وقواعد Firestore.";
    }
  });

  const commentsQuery = query(
    collection(db, "social_comments"),
    where("articleId", "==", articleId),
    where("approved", "==", true),
    orderBy("createdAt", "desc"),
    limit(100)
  );

  onSnapshot(commentsQuery, snapshot => {
    const list = panel.querySelector(".comment-list");
    if (snapshot.empty) {
      list.innerHTML = '<div class="comment-row">لا توجد تعليقات بعد.</div>';
      return;
    }
    list.replaceChildren();
    snapshot.forEach(commentSnapshot => {
      const comment = commentSnapshot.data();
      const row = document.createElement("div");
      row.className = "comment-row";
      const date = comment.createdAt?.toDate ? comment.createdAt.toDate() : null;
      row.innerHTML = `
        <div class="comment-row-head">
          <strong>${escapeText(comment.displayName || "مشارك")}</strong>
          ${auth.currentUser?.uid === comment.uid ? '<button type="button" class="danger firebase-delete">حذف</button>' : ""}
        </div>
        <time>${date ? escapeText(date.toLocaleString("ar-MA")) : ""}</time>
        <p>${escapeText(comment.text)}</p>
      `;
      const deleteButton = row.querySelector(".firebase-delete");
      if (deleteButton) {
        deleteButton.addEventListener("click", async () => {
          try {
            await deleteComment(commentSnapshot.id);
          } catch (error) {
            panel.querySelector(".comment-status").textContent = "تعذر حذف التعليق.";
          }
        });
      }
      list.append(row);
    });
  }, () => {
    panel.querySelector(".comment-list").textContent = "تعذر تحميل التعليقات حاليا.";
  });
}

const detailObserver = new MutationObserver(() => {
  const detail = document.getElementById("detail");
  if (!detail || !detail.classList.contains("active") || detail.dataset.socialReady === "true") return;
  const articleId = detail.dataset.cardId;
  if (!articleId) return;
  detail.dataset.socialReady = "true";
  const panel = document.createElement("section");
  panel.className = "firebase-social";
  detail.append(panel);
  renderSocialPanel(articleId, panel).catch(() => {
    panel.innerHTML = '<p class="comment-status">خدمة التعليقات جاهزة للربط، فعّل تسجيل Google وقواعد Firestore.</p>';
  });
});

const detail = document.getElementById("detail");
if (detail) {
  detailObserver.observe(detail, { childList: true, attributes: true });
}
