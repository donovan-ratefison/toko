// @vitest-environment node
import { describeRepositoriesContract } from "@/data/contract/repositories.contract";
import { createNodeDatabase } from "./node-database";
import { createSqliteRepositoriesWith } from "./repositories";

describeRepositoriesContract("sqlite", async () => createSqliteRepositoriesWith(createNodeDatabase()));
