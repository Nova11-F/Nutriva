import { useNavigate } from "react-router-dom";
import Card from "../../../components/ui/Card";
import Button from "../../../components/ui/Button";
import {
  Plus,
  ChartColumn,
  NotebookPen,
  ShieldAlert,
  Scale,
  Ruler,
  RulerDimensionLine,
  MessageSquareMore,
} from "lucide-react";
import Header from "../../../components/navigation/Header";
import Reveal from "../../../components/Reveal";


export default function GrowthEmpty() {
  const navigate = useNavigate();

  const goAdd = () => navigate("/children/new", { state: { from: "/profile" } });
  const goAssistant = () => navigate("/assistant");
  return (
    <>
      <Header variant="pertumbuhan" />
      <div className="flex flex-col gap-4 mt-6 px-4 md:gap-6">
        <Reveal variant="slide-up">
        <Card className="p-4 md:p-6 flex flex-col gap-2 md:gap-4 items-start justify-between bg-linear-to-r from-background to-soft">
          <div className="w-fit inline-flex items-center gap-2 bg-soft text-primary px-3 py-1.5 rounded-full text-[8px] font-semibold tracking-wide uppercase md:px-4 md:py-2.5 md:text-[10px]">
            <span className="w-1.5 h-1.5 rounded-full bg-primary lg:w-2 lg:h-2"></span>
            Langkah Awal Nutrisi Cerdas
          </div>
          <h2 className="text-2xl text-text font-bold md:text-4xl">
            Tambahkan profil anak untuk mulai memantau pertumbuhan.
          </h2>
          <p className="w-full text-xs text-gray-500 leading-normal tracking-wide md:text-sm">
            Tanpa Profil Anak, Nutriva tidak menampilkan grafik, BB/TB, atau
            analisis pertumbuhan personal. Daftarkan identitas dan tanggal lahir
            si kecil untuk mengakses kalkulator z-score, jadwal vaksinasi, dan
            pemantauan stunting berkala.
          </p>
          <Button
            variant="outline"
            className="flex items-center justify-center text-sm gap-2 lg:text-base md:w-fit"
            onClick={goAdd}
          >
            <Plus strokeWidth={2} className="size-4 lg:size-6" />
            Tambah Profil Anak
          </Button>
        </Card>
        </Reveal>

        <Reveal variant="slide-up">
        <div className="flex flex-col  gap-1 lg:gap-2 px-2 lg:px-4">
          <h2 className="text-lg text-text font-semibold lg:text-2xl">
            Pratinjau Fitur Pemantauan
          </h2>
          <p className="text-gray-500 text-xs lg:text-base">
            Gambaran fitur lengkap yang dapat diakses untuk memantau tumbuh
            kembang si kecil secara optimal.
          </p>
        </div>
        </Reveal>
        <div className="grid grid-cols-1 items-strech justify-between gap-4 lg:grid-cols-3">
           <Reveal variant="pop-up">
          <Card
            variant="default"
            className="group flex flex-col gap-2 p-4 tracking-wide h-full md:p-6 hover:border-secondary hover:shadow-lg hover:shadow-soft transition-all duration-300"
          >
            <div className="bg-soft rounded-lg w-fit p-4 transition-all duration-300 group-hover:bg-primary">
              <ChartColumn
                strokeWidth={2}
                className="size-5 text-primary md:size-6 transition-colors duration-300 group-hover:text-white"
              />
            </div>
            <h3 className="text-base text-text font-semibold flex items-center lg:min-h-14 lg:text-lg">
              Riwayat Pertumbuhan
            </h3>
            <p className="text-xs text-gray-500 tracking-wide lg:text-sm">
              Pantau perkembangan fisik anak secara berkala dengan grafik kurva
              pertumbuhan yang jelas dan mudah dipahami.
            </p>
          </Card>
          </Reveal>

           <Reveal variant="pop-up" delay={0.1}>
          <Card
            variant="default"
            className="group flex flex-col gap-2 p-4 tracking-wide h-full md:p-6 hover:border-secondary hover:shadow-lg hover:shadow-soft transition-all duration-300"
          >
            <div className="bg-soft rounded-lg w-fit p-4 transition-all duration-300 group-hover:bg-primary">
              <ShieldAlert
                strokeWidth={2}
                className="size-5 text-primary md:size-6 transition-colors duration-300 group-hover:text-white"
              />
            </div>
            <h3 className="text-base text-text font-semibold flex items-center lg:min-h-14 lg:text-lg">
              Deteksi Stunting
            </h3>
            <p className="text-xs text-gray-500 tracking-wide lg:text-sm">
              Deteksi dini risiko stunting secara akurat sesuai standar medis
              untuk pencegahan lebih cepat..
            </p>
          </Card>
          </Reveal>

          <Reveal variant="pop-up" delay={0.2}>
          <Card
            variant="default"
            className="group flex flex-col gap-2 p-4 tracking-wide h-full md:p-6 hover:border-secondary hover:shadow-lg hover:shadow-soft transition-all duration-300"
          >
            <div className="bg-soft rounded-lg w-fit p-4 transition-all duration-300 group-hover:bg-primary">
              <NotebookPen
                strokeWidth={2}
                className="size-5 text-primary md:size-6 transition-colors duration-300 group-hover:text-white"
              />
            </div>
            <h3 className="text-base text-text font-semibold flex items-center lg:min-h-14 lg:text-lg">
              Input Data Pertumbuhan
            </h3>
            <p className="text-xs text-gray-500 tracking-wide lg:text-sm">
              Kemudahan entri data fisik balita kapan saja untuk pemantauan
              kesehatan yang konsisten.
            </p>
          </Card>
          </Reveal>
        </div>
        <div className=" grid grid-cols-1 items-stretch gap-4">
          <Reveal variant="slide-up">
          <Card className="flex flex-col gap-2 md:gap-6 md:pt-6">
            <div className="flex items-center justify-start gap-2 md:gap-4">
              <div className="bg-soft p-4 rounded-lg">
                <Ruler className=" size-5 text-primary md:size-6" />
              </div>
              <h3 className="text-lg text-text font-semibold lg:text-2xl">
                Panduan pengukuran Akurat di Rumah
              </h3>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 items-stretch justify-between gap-2 md:gap-4">
              <Card variant="silver" className="flex flex-col gap-4 ">
                <div className="flex gap-2 items-center">
                  <Scale className="size-5 text-secondary md:size-6" />
                  <h4 className="text-base text-text font-semibold flex items-center lg:min-h-14 lg:text-lg">
                    Menimbang Berat Badan
                  </h4>
                </div>
                <p className="text-xs text-gray-500 tracking-wide lg:text-sm">
                  Timbang di pagi hari sebelum sarapan dengan pakaian minimal menggunakan timbangan digital akurat (ketelitian 10–50 g).
                </p>
              </Card>
              <Card variant="silver" className="flex flex-col gap-4">
                <div className="flex gap-2 items-center">
                  <RulerDimensionLine className="size-5 text-secondary md:size-6" />
                  <h4 className="text-base text-text font-semibold flex items-center lg:min-h-14 lg:text-lg">
                    Mengukur Tinggi Badan
                  </h4>
                </div>
                <p className="text-xs text-gray-500 tracking-wide lg:text-sm">
                  Telentang untuk anak &lt; 2 tahun, atau berdiri tegak menempel
                  dinding tanpa alas kaki untuk anak &gt; 2 tahun.
                </p>
              </Card>
            </div>
          </Card>
          </Reveal>

          <Reveal variant="slide-up">
          <Card variant="primary" className="flex flex-col gap-2 p-4 lg:p-6">
            <div className="w-fit inline-flex items-center gap-2 bg-soft text-primary px-3 py-1.5 rounded-full text-[10px] font-semibold tracking-wide uppercase md:px-4 md:py-2.5 ">
              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
              Konsultasi Langsung
            </div>
            <h3 className="text-lg font-bold">
              Ragu dengan grafik tumbuh kembang anak?
            </h3>
            <p className="text-xs tracking-wide lg:text-sm">
              Dapatkan rekomendasi gizi, ASI, dan MPASI tepat untuk berat badan
              ideal si kecil bersama Asisten AI Nutriva.
            </p>
            <Button
              variant="white"
              className="group flex items-center justify-center gap-4"
              onClick={goAssistant}
            >
              <MessageSquareMore
                size={20}
                strokeWidth={3}
                className="text-primary group-hover:text-surface"
              />
              <p className="text-sm font-semibold text-primary group-hover:text-surface">
                Tanya Asisten Ai Nutriva
              </p>
            </Button>
          </Card>
          </Reveal>
        </div>
      </div>
    </>
  );
}
