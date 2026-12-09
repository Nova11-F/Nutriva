export default function ChildLoadError({ retry }) {
  return <div className="p-6 text-center text-red-700" role="alert">
    <p>Profil anak gagal dimuat. Periksa koneksi, lalu coba lagi.</p>
    <button type="button" onClick={retry} className="mt-3 rounded-lg border border-red-300 px-4 py-2 underline">Coba lagi</button>
  </div>;
}
