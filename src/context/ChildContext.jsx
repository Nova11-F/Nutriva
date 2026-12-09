import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { childService } from "../services/childService";
import { ChildContext } from "./ChildContextInstance";

export { ChildContext };

const ACTIVE_KEY = "nutriva_active_child";
const EMPTY = []; 

export function ChildProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [record, setRecord] = useState({ userId: null, list: EMPTY, error: null });
  const [reload, setReload] = useState(0);
  const [activeId, setActiveId] = useState(
    () => {
      try { return localStorage.getItem(ACTIVE_KEY) || null; }
      catch { return null; }
    }
  );

  const childList = record.userId === userId ? record.list : EMPTY;
  const loading = userId !== null && record.userId !== userId;
  const error = record.userId === userId ? record.error : null;
  const retry = useCallback(() => {
    setRecord({ userId: null, list: EMPTY, error: null });
    setReload((n) => n + 1);
  }, []);

  const child = childList.find((c) => c.id === activeId) ?? childList[0] ?? null;

  useEffect(() => {
    if (userId === null) return;
    let ignore = false;

    childService
      .getAllByUserId(userId)
      .then((list) => {
        if (!ignore) setRecord({ userId, list, error: null });
      })
      .catch((cause) => {
        if (!ignore) setRecord({ userId, list: EMPTY, error: cause });
      });

    return () => {
      ignore = true;
    };
  }, [userId, reload]);

  const selectChild = useCallback((id) => {
    setActiveId(id);
    try { localStorage.setItem(ACTIVE_KEY, String(id)); }
    catch (cause) { console.warn("Pilihan anak tidak tersimpan di perangkat ini:", cause); }
  }, []);

  const saveChild = useCallback(
    async (data) => {
      if (loading || error) throw new Error("Profil anak belum berhasil dimuat. Coba lagi sebelum menambah profil.");
      const created = await childService.create(userId, data);
      setRecord((prev) => ({
        userId,
        list: [...(prev.userId === userId ? prev.list : []), created],
        error: null,
      }));
      selectChild(created.id);
      return created;
    },
    [userId, selectChild, loading, error]
  );

  const updateChild = useCallback(
    async (data, id = child?.id) => {
      const updated = await childService.update(id, data);
      setRecord((prev) => ({
        ...prev,
        list: prev.list.map((c) => (c.id === id ? updated : c)),
      }));
      return updated;
    },
    [child]
  );

  const clearChild = useCallback(
    async (id = child?.id) => {
      await childService.remove(id);
      setRecord((prev) => ({ ...prev, list: prev.list.filter((c) => c.id !== id) }));
    },
    [child]
  );

  const value = useMemo(
    () => ({ child, childList, loading, error, retry, selectChild, saveChild, updateChild, clearChild }),
    [child, childList, loading, error, retry, selectChild, saveChild, updateChild, clearChild]
  );

  return <ChildContext.Provider value={value}>{children}</ChildContext.Provider>;
}
