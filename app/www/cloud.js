// Loads Firebase (Google sign-in + the Firestore database) and exposes
// window.SMISKI_CLOUD: a Promise of a small wrapper that tracker.js uses:
//   onUser(cb), signIn(), signOut(), watch(uid, onData, onError),
//   save(uid, items), remove(uid)
//
// On the published site this file runs in the top-level page, and the app
// (inside shinylive's frame) borrows the parent's copy. It has to: shinylive
// gives the app frame a strict cross-origin setting (COEP) that blocks the
// hidden Firebase frame which the Google sign-in popup reports back through,
// so signing in from inside the app frame never completes. R/build_site.R
// adds this script to the top-level page.
//
// When the app runs on its own (shiny::runApp), there's no parent page and
// this file sets things up in the app page itself.
(function () {
  // A parent page already provides it (the published site)
  try {
    if (window.parent !== window && window.parent.SMISKI_CLOUD) return;
  } catch (e) {
    /* parent on another origin: carry on */
  }
  if (window.SMISKI_CLOUD) return;

  // Stand-in used by the browser tests
  if (window.SMISKI_CLOUD_TEST) {
    window.SMISKI_CLOUD = Promise.resolve(window.SMISKI_CLOUD_TEST);
    return;
  }

  var cfg = window.SMISKI_FIREBASE;
  if (!cfg || !cfg.apiKey) return; // sign-in not set up

  // Callbacks may belong to the app frame, which can be reloaded; never let a
  // stale one break Firebase.
  function safe(fn) {
    return function () {
      try {
        return fn && fn.apply(null, arguments);
      } catch (e) {
        /* ignore */
      }
    };
  }

  var FB = "https://www.gstatic.com/firebasejs/12.6.0/";
  window.SMISKI_CLOUD = Promise.all([
    import(FB + "firebase-app.js"),
    import(FB + "firebase-auth.js"),
    import(FB + "firebase-firestore.js")
  ]).then(function (m) {
    var fbApp = m[0], fbAuth = m[1], fs = m[2];
    var app = fbApp.initializeApp(cfg);
    var auth = fbAuth.getAuth(app);
    var db = fs.getFirestore(app);
    var ref = function (uid) {
      return fs.doc(db, "collections", uid);
    };
    return {
      onUser: function (cb) {
        return fbAuth.onAuthStateChanged(auth, safe(cb));
      },
      signIn: function () {
        var provider = new fbAuth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        return fbAuth.signInWithPopup(auth, provider);
      },
      signOut: function () {
        return fbAuth.signOut(auth);
      },
      watch: function (uid, onData, onError) {
        onData = safe(onData);
        return fs.onSnapshot(ref(uid), function (snap) {
          onData(snap.exists() ? snap.data().items || {} : null, snap.metadata.hasPendingWrites);
        }, safe(onError));
      },
      save: function (uid, items) {
        // Copy into this page's own objects before handing to Firestore
        return fs.setDoc(ref(uid), {
          items: JSON.parse(JSON.stringify(items)),
          updatedAt: fs.serverTimestamp()
        });
      },
      remove: function (uid) {
        return fs.deleteDoc(ref(uid));
      }
    };
  });
  window.SMISKI_CLOUD.catch(function () {
    /* Firebase couldn't load; tracker.js hides the sign-in box */
  });
})();
