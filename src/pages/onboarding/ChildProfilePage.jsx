import { useRef, useState } from "react";
import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Form from "../../components/ui/Form";
import Button from "../../components/ui/Button";
import Spinner from "../../components/ui/Spinner";
import ChildLoadError from "../../components/ui/ChildLoadError";
import StepIndicator from "./components/StepIndicator";
import Step1Identity from "./components/Step1Identity";
import Step2Body from "./components/Step2Body";
import Step3Nutrition from "./components/Step3Nutrition";
import Step4Medical from "./components/Step4Medical";
import Step5Parent from "./components/Step5Parent";
import { useAuth } from "../../hooks/useAuth";
import { useChild } from "../../hooks/useChild";
import { useToast } from "../../hooks/useToast";
import { growthService } from "../../services/growthService";
import { ALLERGY_OPTIONS, NO_ALLERGY } from "../../constants/childOptions";
import { buildChildData } from "./childProfileData";
import { todayISO } from "../../utils/formatDate";
import {
  validateIdentity,
  validateBody,
  validateNutrition,
  validateParent,
} from "../../utils/onboardingValidators";
import { motion, AnimatePresence } from "motion/react";

const ALL_STEPS = [
  {
    key: "identity",
    title: "Identitas Dasar",
    Component: Step1Identity,
    validate: validateIdentity,
    description:
      "Kenali anak Anda: foto, nama, tanggal lahir, jenis kelamin, dan urutan kelahiran.",
  },
  {
    key: "body",
    title: "Pengukuran Fisik",
    Component: Step2Body,
    validate: validateBody,
    description:
      "Data antropometri terbaru menjadi titik awal pemantauan pertumbuhan.",
  },
  {
    key: "nutrition",
    title: "Profil Nutrisi",
    Component: Step3Nutrition,
    validate: validateNutrition,
    description:
      "Alergi dan preferensi makan agar rekomendasi menu lebih aman dan sesuai selera.",
  },
  {
    key: "medical",
    title: "Riwayat Kesehatan",
    Component: Step4Medical,
    validate: () => ({}),
    optional: true,
    description: "Riwayat kesehatan anak. Boleh dikosongkan.",
  },
  {
    key: "parent",
    title: "Profil Orang Tua",
    Component: Step5Parent,
    validate: validateParent,
    description: "Lengkapi data Anda sebagai orang tua atau wali.",
  },
];

function buildInitialValues(editing, user) {
  const base = {
    photo: "",
    name: "",
    birthDate: "",
    gender: "",
    birthOrder: "",
    measuredAt: todayISO(),
    weight: "",
    height: "",
    headCircumference: "",
    birthWeight: "",
    birthLength: "",
    feedingType: "",
    allergies: [],
    otherAllergies: [],
    favoriteFoods: [],
    dislikedFoods: [],
    medicalConditions: [],
    medicalNotes: "",
    phone: user?.phone ?? "",
    city: user?.city ?? "",
    role: user?.role ?? "",
  };
  if (!editing) return base;

  const saved = Array.isArray(editing.allergies) ? editing.allergies : [];
  const known = saved.filter((a) => ALLERGY_OPTIONS.includes(a));
  const other = saved.filter((a) => !ALLERGY_OPTIONS.includes(a));

  return {
    ...base,
    photo: editing.photo ?? "",
    name: editing.name,
    birthDate: editing.birthDate,
    gender: editing.gender,
    birthOrder: String(editing.birthOrder ?? ""),
    birthWeight: editing.birthWeight ?? "",
    birthLength: editing.birthLength ?? "",
    weight: editing.initialWeight ?? "",
    height: editing.initialHeight ?? "",
    headCircumference: editing.initialHeadCircumference ?? "",
    feedingType: editing.feedingType ?? "",
    allergies: saved.length === 0 ? [NO_ALLERGY] : known,
    otherAllergies: other,
    favoriteFoods: editing.favoriteFoods ?? [],
    dislikedFoods: editing.dislikedFoods ?? [],
    medicalConditions: editing.medicalConditions ?? [],
    medicalNotes: editing.medicalNotes ?? "",
  };
}

export default function ChildProfilePage({ mode = "onboarding" }) {
  const [params] = useSearchParams();
  const { childId } = useParams();
  const { childList, loading, error, retry } = useChild();
  const parentOnly = mode === "onboarding" && params.get("mode") === "parent";
  const legacyEditId = params.get("edit");
  const editId = mode === "edit" ? childId : mode === "onboarding" ? legacyEditId : null;

  if (parentOnly)
    return <OnboardingWizard key="parent" editing={null} parentOnly />;
  if (loading) return <Spinner center label="Memuat data anak..." />;
  if (error) return <ChildLoadError retry={retry} />;

  const editing = editId ? childList.find((c) => String(c.id) === editId) : null;
  if ((mode === "edit" || (mode === "onboarding" && legacyEditId !== null)) && !editing)
    return <Navigate to="/profile" replace />;

  return <OnboardingWizard key={editing?.id ?? "new"} editing={editing} />;
}

function OnboardingWizard({ editing, parentOnly = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, updateProfile } = useAuth();
  const { saveChild, updateChild, childList } = useChild();
  const { showToast } = useToast();

  const isEdit = Boolean(editing);
  const backTo = location.state?.from ?? "/home";

  const [steps] = useState(() => {
    if (parentOnly) return ALL_STEPS.filter((s) => s.key === "parent");
    if (isEdit) return ALL_STEPS.filter((s) => s.key !== "parent");
    return user?.phone
      ? ALL_STEPS.filter((s) => s.key !== "parent")
      : ALL_STEPS;
  });

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [values, setValues] = useState(() => buildInitialValues(editing, user));

  const saved = useRef({ child: null, growth: false });

  const setValue = (name, value) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  };
  const handleChange = (e) => setValue(e.target.name, e.target.value);

  const current = steps[step];
  const isLast = step === steps.length - 1;
  const { Component } = current;

  const goTo = (n) => {
    setStep(n);
    setErrors({});
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const saveAll = async () => {
    setSaving(true);
    try {
      if (parentOnly) {
        await updateProfile({
          phone: values.phone.replace(/[\s-]/g, ""),
          city: values.city.trim(),
          role: values.role,
        });
        showToast("Profil orang tua diperbarui", "success");
        navigate(backTo);
        return;
      }

      const data = buildChildData(values);

      if (isEdit) {
        await updateChild(data, editing.id);
        showToast(`Profil ${data.name} diperbarui`, "success");
        navigate(backTo);
        return;
      }

      const pendingKey = `nutriva_pending_child_${user?.id}`;
      if (!saved.current.child) {
        let pending = null;
        try { pending = JSON.parse(sessionStorage.getItem(pendingKey) || "null"); }
        catch (cause) { console.warn("Penanda onboarding sebelumnya tidak dapat dibaca:", cause); }
        if (pending?.name === data.name && pending?.birthDate === data.birthDate) {
          saved.current.child = childList.find((c) => c.id === pending.id) || null;
        }
      }
      if (!saved.current.child) {
        saved.current.child = await saveChild(data);
        sessionStorage.setItem(pendingKey, JSON.stringify({ id: saved.current.child.id, name: data.name, birthDate: data.birthDate }));
      } else if (saved.current.child.name !== data.name || saved.current.child.birthDate !== data.birthDate ||
        Number(saved.current.child.initialWeight) !== data.weight || Number(saved.current.child.initialHeight) !== data.height) {
        saved.current.child = await updateChild(data, saved.current.child.id);
        saved.current.growth = false;
        sessionStorage.setItem(pendingKey, JSON.stringify({ id: saved.current.child.id, name: data.name, birthDate: data.birthDate }));
      }

      if (!saved.current.growth) {
        await growthService.saveInitial({
          childId: saved.current.child.id,
          date: values.measuredAt,
          weight: Number(values.weight),
          height: Number(values.height),
          headCircumference: Number(values.headCircumference),
          birthDate: saved.current.child.birthDate || values.birthDate,
          gender: saved.current.child.gender || values.gender,
        });
        saved.current.growth = true;
      }

      if (steps.some((s) => s.key === "parent")) {
        await updateProfile({
          phone: values.phone.replace(/[\s-]/g, ""),
          city: values.city.trim(),
          role: values.role,
        });
      }

      sessionStorage.removeItem(pendingKey);
      showToast(`Profil ${data.name} berhasil disimpan`, "success");
      navigate(backTo);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const stepErrors = current.validate(values, { isEdit });
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length > 0) return;

    if (isLast) saveAll();
    else goTo(step + 1);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg lg:text-2xl font-bold text-gray-900">
            {parentOnly
              ? "Ubah Profil Orang Tua"
              : isEdit
                ? `Ubah Profil ${editing.name}`
                : "Pendaftaran Profil Balita Baru"}
          </h1>
          <p className="mt-1 text-[10px] lg:text-xs text-gray-500">
            {parentOnly
              ? "Perbarui nomor telepon, kota, dan peran Anda."
              : isEdit
                ? "Perbarui data anak. Perubahan akan menyesuaikan rekomendasi nutrisi dan analisis."
                : "Lengkapi data tumbuh kembang dan preferensi gizi si kecil untuk personalisasi menu gizi harian dan grafik."}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate(backTo)}
          className="flex shrink-0 items-center gap-2"
        >
          <ArrowLeft className="size-3" strokeWidth={3} />{" "}
          <span className="hidden md:inline">Batal & Kembali</span>
        </Button>
      </div>

      <StepIndicator steps={steps} current={step} />

      <div>
        <h2 className="text-md font-semibold text-text lg:text-lg">
          {current.title}
        </h2>
        <p className="mb-4 text-xs text-gray-500 lg:text-sm">
          {current.description}
        </p>

        <Form
          onSubmit={handleSubmit}
          footer={
            <div className="flex items-center justify-between gap-2">
              {step > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => goTo(step - 1)}
                  className="flex items-center gap-2"
                >
                  <ArrowLeft className="size-3" strokeWidth={3} /> Kembali
                </Button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <Button
                  type="submit"
                  loading={saving}
                  className="flex items-center gap-2"
                >
                  {isLast ? (
                    isEdit ? (
                      "Simpan Perubahan"
                    ) : (
                      "Simpan & Mulai"
                    )
                  ) : (
                    <>
                      Lanjut <ArrowRight className="size-3" strokeWidth={3} />
                    </>
                  )}
                </Button>
              </div>
            </div>
          }
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={current.key}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{
                duration: 0.3,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <Component
                values={values}
                errors={errors}
                onChange={handleChange}
                setValue={setValue}
                isEdit={isEdit}
              />
            </motion.div>
          </AnimatePresence>
        </Form>
      </div>
    </div>
  );
}
