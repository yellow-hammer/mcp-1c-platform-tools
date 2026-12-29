/**
 * Тесты paramsForCommand: набор параметров инструмента зависит от команды.
 */
import { describe, it } from "node:test";
import assert from "node:assert";
import { paramsForCommand } from "../src/toolParams.js";

/** Имена параметров схемы для команды. */
function keys(commandId: string): string[] {
	return Object.keys(paramsForCommand(commandId)).sort();
}

describe("paramsForCommand", () => {
	it("общие параметры есть у любой команды", () => {
		for (const id of ["1c-platform-tools.test.xunit", "1c-platform-tools.env.selectProfile"]) {
			const shape = keys(id);
			assert.ok(shape.includes("projectPath"), `projectPath у ${id}`);
			assert.ok(shape.includes("wait"), `wait у ${id}`);
		}
	});

	it("прогон тестов не получает sha, frameworks и параметры Предприятия", () => {
		const shape = keys("1c-platform-tools.test.xunit");
		assert.ok(!shape.includes("sha"));
		assert.ok(!shape.includes("frameworks"));
		assert.ok(!shape.includes("execute"));
		assert.ok(shape.includes("settingsFile"), "настройки прогона нужны");
	});

	it("при загрузке изменений sha есть только у конфигурации", () => {
		assert.ok(keys("1c-platform-tools.cf.loadIncrement").includes("sha"));
		assert.ok(!keys("1c-platform-tools.cf.load").includes("sha"));
		const cfe = keys("1c-platform-tools.cfe.loadIncrement");
		assert.ok(!cfe.includes("sha"));
		assert.ok(cfe.includes("extensions") && cfe.includes("updateDb"));
	});

	it("выбор профиля получает profile и обходится без настроек прогона", () => {
		const shape = keys("1c-platform-tools.env.selectProfile");
		assert.ok(shape.includes("profile"));
		assert.ok(!shape.includes("settingsFile"));
		assert.ok(!shape.includes("ibConnection"));
	});

	it("выбор окружения получает environment и обходится без настроек прогона", () => {
		const shape = keys("1c-platform-tools.env.selectEnvironment");
		assert.ok(shape.includes("environment"));
		assert.ok(!shape.includes("profile"));
		assert.ok(!shape.includes("settingsFile"));
		assert.ok(!keys("1c-platform-tools.env.selectProfile").includes("environment"));
	});

	it("прогон пайплайна получает профиль и окружение на этот прогон", () => {
		const shape = keys("1c-platform-tools.pipelines.run");
		assert.ok(shape.includes("pipeline"));
		assert.ok(shape.includes("profile"));
		assert.ok(shape.includes("environment"));
		assert.ok(!keys("1c-platform-tools.test.xunit").includes("environment"));
	});

	it("настройка тестов получает frameworks", () => {
		assert.ok(keys("1c-platform-tools.test.configure").includes("frameworks"));
	});

	it("прогон в сеансе Vanessa Automation получает файл и сценарий, состояние - прогон", () => {
		const run = keys("1c-platform-tools.test.vanessaSessionRun");
		assert.ok(run.includes("featurePath"));
		assert.ok(run.includes("scenario"));
		assert.ok(keys("1c-platform-tools.test.vanessaSessionStatus").includes("runId"));
		assert.ok(!keys("1c-platform-tools.test.vanessaSessionStart").includes("featurePath"));
	});

	it("командам тестовых расширений тоже доступен отбор", () => {
		assert.ok(keys("1c-platform-tools.test.loadExtensions").includes("extensions"));
		assert.ok(keys("1c-platform-tools.test.compileExtensions").includes("extensions"));
		assert.ok(!keys("1c-platform-tools.test.yaxunit").includes("extensions"));
	});

	it("команды расширений конфигурации получают extensions", () => {
		assert.ok(keys("1c-platform-tools.cfe.compile").includes("extensions"));
		assert.ok(!keys("1c-platform-tools.build.cf").includes("extensions"));
	});

	it("сборка и выгрузка в файл получают outputDirectory и outputName", () => {
		for (const id of ["1c-platform-tools.cf.compile", "1c-platform-tools.cfe.unload", "1c-platform-tools.epf.compileReport"]) {
			const shape = keys(id);
			assert.ok(shape.includes("outputDirectory"), `outputDirectory у ${id}`);
			assert.ok(shape.includes("outputName"), `outputName у ${id}`);
		}
		assert.ok(!keys("1c-platform-tools.cf.decompile").includes("outputName"));
		assert.ok(!keys("1c-platform-tools.test.compileExtensions").includes("outputName"));
	});

	it("запуск Предприятия получает execute и command: ими открывают обработку", () => {
		const shape = keys("1c-platform-tools.run.enterprise");
		assert.ok(shape.includes("execute"));
		assert.ok(shape.includes("command"));
	});

	it("схема заметно короче прежней общей", () => {
		assert.ok(keys("1c-platform-tools.env.selectProfile").length <= 3);
	});
});

describe("paramsForCommand: сеансы и цепочки", () => {
	it("сеансам доступны параметры разового вызова", () => {
		const lock = Object.keys(paramsForCommand("1c-platform-tools.session.lock"));
		assert.ok(lock.includes("lockMessage"), "нет сообщения блокировки");
		assert.ok(lock.includes("accessCode"), "нет кода допуска");
		assert.ok(!lock.includes("sessionFilter"), "отбор нужен только завершению сеансов");

		const kill = Object.keys(paramsForCommand("1c-platform-tools.session.kill"));
		assert.ok(kill.includes("sessionFilter"), "нет отбора сеансов");
		assert.ok(kill.includes("keepSessionsUnlocked"), "нет отказа от блокировки");
	});

	it("завершение, проверка и список сеансов различаются параметрами", () => {
		const kill = Object.keys(paramsForCommand("1c-platform-tools.session.kill"));
		assert.ok(kill.includes("sessionRetry"), "нечем задать число попыток");
		assert.ok(kill.includes("sessionTimeout"), "нечем задать ожидание");

		const closed = Object.keys(paramsForCommand("1c-platform-tools.session.checkClosed"));
		assert.ok(closed.includes("sessionTimeout"), "нечем подождать освобождения базы");
		assert.ok(!closed.includes("keepSessionsUnlocked"), "проверка сеансы не завершает");

		const list = Object.keys(paramsForCommand("1c-platform-tools.session.list"));
		assert.ok(list.includes("sessionConnections"), "нечем запросить соединения");
		assert.ok(list.includes("sessionFilter"), "список тоже умеет отбор");
		assert.ok(!list.includes("keepSessionsUnlocked"), "список ничего не завершает");
	});

	it("обновление зависимостей требует цель и не принимает настройки прогона", () => {
		const shape = paramsForCommand("1c-platform-tools.dependencies.upgrade");
		assert.ok("dependencyTarget" in shape, "агенту нечем выбрать цель обновления");
		assert.ok("packageName" in shape, "нечем ограничить один пакет");
		assert.ok(!("settingsFile" in shape), "настройки vanessa-runner установке зависимостей не задаются");
		assert.strictEqual(shape.dependencyTarget.safeParse("patch").success, true);
		assert.strictEqual(shape.dependencyTarget.safeParse("nightly").success, false);
	});

	it("запуск цепочки требует идентификатор пайплайна", () => {
		const shape = paramsForCommand("1c-platform-tools.pipelines.run");
		assert.ok("pipeline" in shape, "агенту нечем выбрать цепочку");
		assert.ok(!("settingsFile" in shape), "настройки vanessa-runner цепочке не задаются");
	});

	it("запуск Предприятия принимает обработку и параметры запуска", () => {
		const shape = Object.keys(paramsForCommand("1c-platform-tools.run.enterprise"));
		assert.ok(shape.includes("execute"), "нет пути к обработке");
		assert.ok(shape.includes("command"), "нет строки параметров /C");
	});
});

describe("paramsForCommand: проекты окна", () => {
	it("выбор проекта требует root и не принимает projectPath", () => {
		const shape = paramsForCommand("1c-platform-tools.project.select");
		assert.deepStrictEqual(Object.keys(shape).sort(), ["root", "wait"]);
		assert.strictEqual(shape.root.safeParse(undefined).success, false, "root обязателен");
		assert.strictEqual(shape.root.safeParse("C:/work/erp").success, true);
	});

	it("список проектов обходится без параметров команды", () => {
		assert.deepStrictEqual(keys("1c-platform-tools.project.list"), ["wait"]);
	});

	it("инициализация проекта получает каталог в projectPath без настроек прогона", () => {
		assert.deepStrictEqual(keys("1c-platform-tools.project.initialize"), ["projectPath", "wait"]);
	});
});

describe("paramsForCommand: стандартный интерфейс OData", () => {
	it("запрос получает ресурс, метод, адрес, выборку и тело, но не строку подключения", () => {
		const shape = keys("1c-platform-tools.odata.query");
		for (const name of ["resource", "method", "url", "filter", "select", "expand", "orderby", "top", "skip", "body", "settingsFile"]) {
			assert.ok(shape.includes(name), `нет параметра ${name}`);
		}
		assert.ok(!shape.includes("ibConnection"), "базу задаёт адрес публикации");
	});

	it("ресурс обязателен, метод только из поддерживаемых", () => {
		const shape = paramsForCommand("1c-platform-tools.odata.query");
		assert.strictEqual(shape.resource.safeParse(undefined).success, false);
		assert.strictEqual(shape.method.safeParse("PATCH").success, true);
		assert.strictEqual(shape.method.safeParse("PUT").success, true);
		assert.strictEqual(shape.method.safeParse("MERGE").success, false);
		assert.strictEqual(shape.top.safeParse(-1).success, false);
		assert.strictEqual(shape.body.safeParse('{"Description":"Стол"}').success, true);
	});

	it("состав получает include, exclude и available вместе с настройками профиля", () => {
		const shape = keys("1c-platform-tools.odata.setup");
		for (const name of ["include", "exclude", "available", "settingsFile", "ibConnection"]) {
			assert.ok(shape.includes(name), `нет параметра ${name}`);
		}
		assert.ok(!shape.includes("resource"));
	});
});

describe("paramsForCommand: каталоги расширений из базы", () => {
	it("extensions описывает выбор, как у остальных команд расширений", () => {
		const init = paramsForCommand("1c-platform-tools.cfe.initializeFromIb").extensions.description ?? "";
		const dump = paramsForCommand("1c-platform-tools.cfe.dump").extensions.description ?? "";
		assert.match(init, /в базе/);
		assert.match(init, /сохранённый выбор/);
		assert.match(dump, /сохранённый выбор/);
	});
});

describe("paramsForCommand: схема компоновки данных", () => {
	const expected: Record<string, string[]> = {
		read: ["path", "projectPath", "variant", "wait"],
		apply: ["op", "params", "path", "projectPath", "wait"],
		validate: ["path", "projectPath", "wait"],
		typeDictionary: ["path", "projectPath", "wait"],
		query: ["action", "autofill", "dataSet", "eol", "lang", "model", "path", "projectPath", "text", "wait"],
		templateAdd: ["makeMain", "name", "ownerPath", "projectPath", "wait"],
		templateRemove: ["name", "ownerPath", "projectPath", "wait"],
	};
	for (const [command, params] of Object.entries(expected)) {
		it(`dcs.${command} получает свои параметры без настроек прогона`, () => {
			assert.deepStrictEqual(keys(`1c-platform-tools.dcs.${command}`), params);
		});
	}

	it("обязательны адрес файла, операция, действие и имя макета", () => {
		const required = (command: string) => Object.entries(paramsForCommand(`1c-platform-tools.dcs.${command}`))
			.filter(([, schema]) => !schema.safeParse(undefined).success)
			.map(([name]) => name)
			.sort();
		assert.deepStrictEqual(required("read"), ["path"]);
		assert.deepStrictEqual(required("apply"), ["op", "path"]);
		assert.deepStrictEqual(required("validate"), ["path"]);
		assert.deepStrictEqual(required("typeDictionary"), ["path"]);
		assert.deepStrictEqual(required("query"), ["action"], "parse по text и build обходятся без path");
		assert.deepStrictEqual(required("templateAdd"), ["name", "ownerPath"]);
		assert.deepStrictEqual(required("templateRemove"), ["name", "ownerPath"]);
	});
});

describe("paramsForCommand: только действующие параметры", () => {
	const settingsOf = (command: string) =>
		keys(`1c-platform-tools.${command}`).filter((name) => name === "settingsFile" || name === "ibConnection");

	it("команды без vanessa-runner не получают settingsFile и ibConnection", () => {
		for (const command of [
			"debug.measure.start", "server.start", "serviceFiles.createEnvJson", "edt.validate", "run.edt", "dcs.read",
			"package.build", "tasks.edit", "syntaxCheck.refresh", "syntaxCheck.clear",
			"cf.convert", "cfe.convert", "cfe.borrowObject", "epf.clearCache", "epf.addBspRegistration",
			"test.allure", "test.configure", "test.mutatos", "test.onescript",
		]) {
			assert.deepStrictEqual(settingsOf(command), [], command);
		}
	});

	it("команды vanessa-runner и сеанс Vanessa Automation сохраняют оба параметра", () => {
		for (const command of [
			"infobase.create", "infobase.dumpDt", "cf.load", "cf.decompile", "cfe.load", "cfe.initializeFromIb",
			"epf.compileReport", "epf.run", "run.enterprise", "run.designer", "syntaxCheck.run", "odata.setup",
			"test.xunit", "test.vanessa", "test.yaxunit", "test.addYaxunit", "test.loadExtensions", "test.compileEpf",
			"test.vanessaSessionStart", "test.vanessaSessionRun", "test.vanessaSessionStatus", "test.vanessaSessionStop",
			"session.lock", "session.kill", "session.lockJobs",
		]) {
			assert.deepStrictEqual(settingsOf(command), ["settingsFile", "ibConnection"].sort(), command);
		}
	});

	it("из двух настроек остаётся та, которую команда читает", () => {
		assert.deepStrictEqual(settingsOf("infobase.initialize"), ["ibConnection"], "файл настроек у команды свой");
		assert.deepStrictEqual(settingsOf("test.validateEdt"), ["settingsFile"], "базы у проверки EDT нет");
		assert.deepStrictEqual(settingsOf("session.list"), ["settingsFile"], "в 3.x строки подключения у команд кластера нет");
	});

	it("заимствование объекта не получает выбор расширений", () => {
		assert.deepStrictEqual(keys("1c-platform-tools.cfe.borrowObject"), ["projectPath", "wait"]);
	});

	it("параметры блокировки есть только у команд, которые их применяют", () => {
		const lockOf = (command: string) => keys(`1c-platform-tools.session.${command}`)
			.filter((name) => ["accessCode", "lockEnd", "lockMessage", "lockStart"].includes(name));
		assert.deepStrictEqual(lockOf("lock"), ["accessCode", "lockEnd", "lockMessage", "lockStart"]);
		assert.deepStrictEqual(lockOf("unlock"), ["accessCode"]);
		for (const command of ["kill", "checkClosed", "list", "lockJobs", "unlockJobs"]) {
			assert.deepStrictEqual(lockOf(command), [], command);
		}
	});
});
