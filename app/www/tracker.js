// Smiski Tracker: saves each visitor's collection in their own browser
// (localStorage), syncs it to their account when they sign in (Firebase),
// and passes ticks and dates to the Shiny server.
$(function () {
  var KEY = "smiskitracker-v1";
  var ACCOUNT_KEY = "smiskitracker-account"; // which account this browser's copy belongs to

  function clean(data) {
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  }

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      return clean(raw ? JSON.parse(raw) : {});
    } catch (e) {
      return {};
    }
  }

  function writeLocal(data) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(clean(data)));
    } catch (e) {
      /* storage blocked (private window); the session still works */
    }
  }

  function getAccount() {
    try {
      return window.localStorage.getItem(ACCOUNT_KEY);
    } catch (e) {
      return null;
    }
  }

  function setAccount(uid) {
    try {
      if (uid) window.localStorage.setItem(ACCOUNT_KEY, uid);
      else window.localStorage.removeItem(ACCOUNT_KEY);
    } catch (e) {
      /* ignore */
    }
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  // Hand the saved collection to the server once the session is up. The
  // event can fire before or after this script runs, so cover both cases.
  var sent = false;
  function sendSaved() {
    if (sent || !window.Shiny || !Shiny.setInputValue) return;
    sent = true;
    Shiny.setInputValue("saved_state", { data: load() });
  }
  $(document).on("shiny:sessioninitialized shiny:connected", sendSaved);
  if (window.Shiny && Shiny.shinyapp && Shiny.shinyapp.isConnected()) sendSaved();

  // Run fn once the saved collection has been handed to the server
  function whenReady(fn) {
    if (sent) return fn();
    $(document).one("shiny:sessioninitialized shiny:connected", function () {
      sendSaved();
      fn();
    });
  }

  // The server saves after every change; keep the browser copy and, when
  // signed in, the account copy up to date.
  Shiny.addCustomMessageHandler("smiski_save", function (msg) {
    var data = clean(msg && msg.data);
    writeLocal(data);
    queueCloudSave(data);
  });

  Shiny.addCustomMessageHandler("smiski_progress", function (m) {
    var card = document.querySelector('.smiski-card[data-col="' + m.key + '"]');
    if (!card) return;
    card.querySelector(".owned").textContent = m.owned;
    card.querySelector(".fill").style.width = (100 * m.owned / m.total) + "%";
    card.classList.toggle("complete", m.owned === m.total);
    if (m.celebrate) {
      card.classList.remove("pop");
      void card.offsetWidth; // restart the animation
      card.classList.add("pop");
    }
  });

  $(document).on("change", ".smiski-check", function () {
    var li = this.closest(".figure");
    var dateEl = li.querySelector(".smiski-date");
    var have = this.checked;
    li.classList.toggle("have", have);
    if (have && !dateEl.value) dateEl.value = today();
    if (!have) dateEl.value = "";
    Shiny.setInputValue(
      "toggle",
      { id: this.dataset.id, have: have, date: dateEl.value },
      { priority: "event" }
    );
  });

  // ---- Phone menu ----------------------------------------------------------
  // On small screens the sidebar slides in over the page. The ☰ button,
  // "Show figures", tapping the dimmed page, or Escape open and close it.
  var phone = window.matchMedia("(max-width: 575.98px)");
  function menuIsOpen() {
    return document.body.classList.contains("menu-open");
  }
  function setMenu(open) {
    var header = document.querySelector(".bslib-page-sidebar > .navbar, .bslib-page-title");
    if (header) {
      document.documentElement.style.setProperty(
        "--menu-top", Math.max(0, header.getBoundingClientRect().bottom) + "px"
      );
    }
    document.body.classList.toggle("menu-open", open);
    document.querySelectorAll(".menu-btn").forEach(function (btn) {
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.setAttribute("aria-label", open ? "Close menu" : "Menu");
      btn.classList.toggle("open", open);
    });
    var sb = document.querySelector(".bslib-sidebar-layout > .sidebar");
    if (sb && open) sb.scrollTop = 0;
  }
  $(document).on("click", ".menu-btn", function () {
    setMenu(!menuIsOpen());
  });
  $(document).on("click", ".menu-done", function () {
    setMenu(false);
  });
  // Tapping the dimmed page behind the menu closes it
  $(document).on("click", ".menu-backdrop", function () {
    setMenu(false);
  });
  $(document).on("keydown", function (e) {
    if (e.key === "Escape" && menuIsOpen()) setMenu(false);
  });
  // Turning a phone sideways into a wide screen shouldn't leave it stuck open
  phone.addEventListener("change", function (e) {
    if (!e.matches) setMenu(false);
  });
  $("body").append('<div class="menu-backdrop" aria-hidden="true"></div>');

  $(document).on("change", ".smiski-date", function () {
    Shiny.setInputValue(
      "date_change",
      { id: this.dataset.id, date: this.value },
      { priority: "event" }
    );
  });

  // ---- Accounts and syncing ------------------------------------------------
  // Signing in is optional. When signed in, the collection lives in the
  // account (Firestore document collections/<user id>) and every device
  // signed in to it stays in step. The browser keeps a copy so the site still
  // opens instantly and works offline.
  //
  // `cloud` is a small wrapper with onUser, signIn, signOut, watch, save and
  // remove, built from Firebase below (or a stand-in used by the tests).

  var cloud = null;
  var user = null;
  var ready = false; // true once the account's copy has been read
  var lastSynced = null; // JSON of what the account holds, to skip echoes
  var saveTimer = null;
  var pushes = 0;

  // JSON with sorted keys, so equal collections compare equal
  function stable(data) {
    data = clean(data);
    var out = {};
    Object.keys(data).sort().forEach(function (k) {
      var r = data[k] || {};
      if (r.have) out[k] = { have: true, date: typeof r.date === "string" ? r.date : "" };
    });
    return JSON.stringify(out);
  }

  // Combine two copies: owned in either counts as owned; keep the earliest date
  function merge(a, b) {
    var out = JSON.parse(stable(a));
    var other = JSON.parse(stable(b));
    Object.keys(other).forEach(function (k) {
      if (!out[k]) out[k] = other[k];
      else if (other[k].date && (!out[k].date || other[k].date < out[k].date)) out[k].date = other[k].date;
    });
    return out;
  }

  // Show a collection from the account in the app
  function applyToApp(data) {
    writeLocal(data);
    whenReady(function () {
      Shiny.setInputValue("cloud_state", { data: clean(data), n: ++pushes }, { priority: "event" });
    });
  }

  function setStatus(text, kind) {
    var el = document.querySelector("#account .account-status");
    if (!el) return;
    el.textContent = text || "";
    el.dataset.kind = kind || "";
  }

  function render() {
    var box = document.getElementById("account");
    if (!box) return;
    box.hidden = !cloud;
    box.dataset.state = user ? "in" : "out";
    document.body.classList.toggle("cloud-on", !!cloud);
    var title = document.querySelector(".storage-title");
    if (title) {
      title.textContent = user ? "Your collection is saved to your account" :
        "Your collection is saved in this browser";
    }
    if (user) {
      box.querySelector(".account-name").textContent = user.displayName || "Signed in";
      box.querySelector(".account-email").textContent = user.email || "";
      var pic = box.querySelector(".account-photo");
      if (user.photoURL) {
        pic.src = user.photoURL;
        pic.hidden = false;
      } else {
        pic.hidden = true;
      }
    }
    whenReady(function () {
      Shiny.setInputValue("signed_in", !!user);
    });
  }

  function queueCloudSave(data) {
    if (!cloud || !user || !ready) return;
    var json = stable(data);
    if (json === lastSynced) return;
    lastSynced = json;
    setStatus("Saving…", "busy");
    clearTimeout(saveTimer);
    var uid = user.uid;
    saveTimer = setTimeout(function () {
      cloud.save(uid, JSON.parse(json)).then(function () {
        if (user && user.uid === uid) setStatus("All changes saved to your account", "ok");
      }).catch(function () {
        lastSynced = null; // try again with the next change
        setStatus("Couldn't save to your account. Your changes are kept on this device.", "error");
      });
    }, 600);
  }

  function startCloud(c) {
    cloud = c;
    render();
    var stopWatching = null;

    cloud.onUser(function (u) {
      if (stopWatching) {
        stopWatching();
        stopWatching = null;
      }
      clearTimeout(saveTimer);
      ready = false;
      lastSynced = null;

      if (!u) {
        var hadAccount = !!getAccount();
        user = null;
        render();
        if (hadAccount) {
          // Signed out: this browser's copy belonged to the account, so clear
          // it (it's safe in the account) and start from an empty checklist.
          setAccount(null);
          applyToApp({});
          setStatus("Signed out. Your collection is still saved in your account.", "ok");
        } else {
          setStatus("", "");
        }
        return;
      }

      user = u;
      render();
      setStatus("Syncing…", "busy");
      var first = true;
      stopWatching = cloud.watch(u.uid, function (items, pending) {
        if (pending || !user || user.uid !== u.uid) return;
        var inAccount = items ? clean(items) : null;

        if (first) {
          first = false;
          var local = load();
          var result;
          if (getAccount() === u.uid && inAccount) {
            // This browser already syncs with this account: the account wins
            result = inAccount;
          } else {
            // First sign-in here: keep everything from both
            result = merge(local, inAccount || {});
          }
          setAccount(u.uid);
          ready = true;
          lastSynced = inAccount ? stable(inAccount) : null;
          applyToApp(result);
          if (stable(result) !== lastSynced) {
            queueCloudSave(result);
          } else {
            setStatus("All changes saved to your account", "ok");
          }
          return;
        }

        // A change made on another device
        var json = stable(inAccount || {});
        if (json === lastSynced) return;
        lastSynced = json;
        applyToApp(JSON.parse(json));
        setStatus("Updated from your other device", "ok");
      }, function () {
        setStatus("Couldn't reach your account. Changes are kept on this device for now.", "error");
      });
    });
  }

  $(document).on("click", "#account .account-signin", function () {
    if (!cloud) return;
    setStatus("Opening Google sign-in…", "busy");
    cloud.signIn().catch(function (err) {
      var code = (err && err.code) || "";
      setStatus(
        code.indexOf("popup-blocked") >= 0 ? "Your browser blocked the sign-in window. Allow pop-ups for this site and try again." :
        code.indexOf("popup-closed") >= 0 || code.indexOf("cancelled") >= 0 ? "" :
        "Sign-in didn't work. Please try again.",
        "error"
      );
    });
  });

  $(document).on("click", "#account .account-signout", function () {
    if (cloud && user) cloud.signOut();
  });

  $(document).on("click", "#account .account-delete", function () {
    if (!cloud || !user) return;
    var ok = window.confirm(
      "Delete the collection saved in your account? This removes it from every device " +
      "and signs you out. It can't be undone."
    );
    if (!ok) return;
    var uid = user.uid;
    clearTimeout(saveTimer);
    ready = false;
    cloud.remove(uid).then(function () {
      return cloud.signOut();
    }).catch(function () {
      setStatus("Couldn't delete your saved collection. Please try again.", "error");
    });
  });

  // Load Firebase only when the site has been set up for it
  if (window.SMISKI_CLOUD_TEST) {
    startCloud(window.SMISKI_CLOUD_TEST);
  } else if (window.SMISKI_FIREBASE && window.SMISKI_FIREBASE.apiKey) {
    var FB = "https://www.gstatic.com/firebasejs/12.6.0/";
    Promise.all([
      import(FB + "firebase-app.js"),
      import(FB + "firebase-auth.js"),
      import(FB + "firebase-firestore.js")
    ]).then(function (m) {
      var fbApp = m[0], fbAuth = m[1], fs = m[2];
      var app = fbApp.initializeApp(window.SMISKI_FIREBASE);
      var auth = fbAuth.getAuth(app);
      var db = fs.getFirestore(app);
      var ref = function (uid) {
        return fs.doc(db, "collections", uid);
      };
      startCloud({
        onUser: function (cb) {
          return fbAuth.onAuthStateChanged(auth, cb);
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
          return fs.onSnapshot(ref(uid), function (snap) {
            onData(snap.exists() ? snap.data().items || {} : null, snap.metadata.hasPendingWrites);
          }, onError);
        },
        save: function (uid, items) {
          return fs.setDoc(ref(uid), { items: items, updatedAt: fs.serverTimestamp() });
        },
        remove: function (uid) {
          return fs.deleteDoc(ref(uid));
        }
      });
    }).catch(function () {
      var box = document.getElementById("account");
      if (box) box.hidden = true; // sign-in unavailable; the site still works
    });
  }
});
