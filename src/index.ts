#!/usr/bin/env node
import "dotenv/config";
import { Command } from "commander";
import { loginCommand } from "./commands/login.js";
import { searchCommand } from "./commands/search.js";
import { bookCommand } from "./commands/book.js";
import { listCommand } from "./commands/list.js";
import { cancelCommand } from "./commands/cancel.js";
import { watchCommand } from "./commands/watch.js";

const program = new Command();

program
  .name("covers")
  .description("CLI tool for interacting with Resy.com")
  .version("0.1.0");

program.addCommand(loginCommand);
program.addCommand(searchCommand);
program.addCommand(bookCommand);
program.addCommand(listCommand);
program.addCommand(cancelCommand);
program.addCommand(watchCommand);

program.parse(process.argv);
