import { useChild } from "../../hooks/useChild";
import Spinner from "../../components/ui/Spinner";
import ChildLoadError from "../../components/ui/ChildLoadError";
import NoChildState from "../../components/ui/NoChildState";
import AssistantChat from "./components/AssistantChat";

export default function AssistantPage() {
  const { child, loading, error, retry } = useChild();

  if (loading) return <Spinner center label="Memuat data anak..." />;
  if (error) return <ChildLoadError retry={retry} />;
  if (!child) return <NoChildState feature="Asisten AI" />;

  return <AssistantChat key={child.id} child={child} />;
}
