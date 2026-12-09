import { useChild } from "../../hooks/useChild";
import Spinner from "../../components/ui/Spinner";
import ChildLoadError from "../../components/ui/ChildLoadError";
import HomeEmpty from "./components/HomeEmpty";
import HomeDashboard from "./components/HomeDashboard";

export default function HomePage() {
  const { child, loading, error, retry } = useChild();

  if (loading) return <Spinner size="lg" center label="Memuat data anak..." />;
  if (error) return <ChildLoadError retry={retry} />;
  if (!child) return <HomeEmpty />;
  return <HomeDashboard child={child} />;
}
