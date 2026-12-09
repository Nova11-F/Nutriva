import { useChild } from "../../hooks/useChild";
import Spinner from "../../components/ui/Spinner";
import ChildLoadError from "../../components/ui/ChildLoadError";
import NutritionEmpty from "./components/NutritionEmpty";
import NutritionContent from "./components/NutritionContent";

export default function HomePage() {
  const { child, loading, error, retry } = useChild();

  if (loading) return <Spinner size="lg" center label="Memuat data anak..." />;
  if (error) return <ChildLoadError retry={retry} />;
  if (!child) return <NutritionEmpty />;
  return <NutritionContent child={child} />;
}
