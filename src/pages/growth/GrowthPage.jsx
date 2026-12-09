import { useChild } from "../../hooks/useChild";
import Spinner from "../../components/ui/Spinner";
import ChildLoadError from "../../components/ui/ChildLoadError";
import GrowthEmpty from "./components/GrowthEmpty";
import GrowthContent from "./components/GrowthContent";

export default function HomePage() {
  const { child, loading, error, retry } = useChild();

  if (loading) return <Spinner size="lg" center label="Memuat data anak..." />;
  if (error) return <ChildLoadError retry={retry} />;
  if (!child) return <GrowthEmpty />;
  return <GrowthContent child={child} />;
}
