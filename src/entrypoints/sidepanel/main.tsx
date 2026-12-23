import { render } from "preact";
import { App } from "../../panel/App";
import { byId } from "../../ui/dom";
import "../../ui/styles.css";
import "../../panel/panel.css";

render(<App />, byId("app"));
