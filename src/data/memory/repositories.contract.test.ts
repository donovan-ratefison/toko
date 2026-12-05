import { describeRepositoriesContract } from "@/data/contract/repositories.contract";
import { createMemoryRepositories } from "./repositories";

describeRepositoriesContract("memory", async () => createMemoryRepositories());
