/* Each successful snapshot is committed atomically. Compare the loaded version
 * inside the very same read-write transaction before allowing any replacement.
 * A legacy snapshot is distinct from an absent key. */
(function (root) {
  "use strict";
  const REV = "__cropStorageRevision";
  const absent = { present: false, revision: null };
  function tag(cursor) {
    if (!cursor) return { ...absent };
    const value = cursor.value;
    const revision = value?.[REV];
    if (
      revision !== undefined &&
      (typeof revision !== "string" || !/^c[a-z0-9-]{1,72}$/i.test(revision))
    ) {
      throw Error("Unrecognized storage revision.");
    }
    return { present: true, revision: revision ?? null };
  }
  function same(a, b) {
    return a.present === b.present && a.revision === b.revision;
  }
  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("crophandoff-workbench-v1", 1);
      let refused = false;
      request.onupgradeneeded = () => request.result.createObjectStore("desk");
      request.onsuccess = () => {
        const db = request.result;
        if (refused) {
          db.close();
          return;
        }
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () =>
        reject(request.error || Error("Could not open local storage."));
      request.onblocked = () => {
        refused = true;
        reject(Error("Close other CropHandoff windows and try again."));
      };
    });
  }
  async function tx(mode, callback) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction("desk", mode);
        const store = transaction.objectStore("desk");
        let result, failure;
        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () => {}; // the default abort will deliver the error
        transaction.onabort = () =>
          reject(
            failure ||
              transaction.error ||
              Error("Local storage transaction interrupted."),
          );
        function abort(error) {
          failure = error;
          try {
            transaction.abort();
          } catch {
            reject(error);
          }
        }
        const read = store.openCursor("current");
        read.onsuccess = () => {
          try {
            result = callback(read.result, store);
          } catch (e) {
            abort(e);
          }
        };
      });
    } finally {
      db.close();
    }
  }
  root.CropDB = {
    load: () =>
      tx("readonly", (cursor) => ({
        version: tag(cursor),
        data: cursor?.value,
      })),
    save: (snapshot, expected) =>
      tx("readwrite", (cursor, store) => {
        if (!expected || !same(tag(cursor), expected)) {
          let err = Error("Another desk changed local storage.");
          err.name = "DeskConflict";
          throw err;
        }
        const revision = root.CropModel.id();
        store.put({ ...snapshot, [REV]: revision }, "current");
        return { present: true, revision };
      }),
  };
})(globalThis);
