// Lets tests import mod files: maps Herdr's bare module names to the stubs beside this file.
import { register } from "node:module";

register(new URL("./hooks.mjs", import.meta.url));
