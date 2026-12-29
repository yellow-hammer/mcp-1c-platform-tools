/**
 * Тесты сборки MCP-сервера: проверяют то, что видит агент.
 *
 * Сервер поднимается целиком и опрашивается настоящим клиентом MCP через
 * транспорт в памяти, а команды расширения подменяются подделкой: так
 * проверяются список инструментов, схемы параметров и признак ошибки.
 */
import { describe, it } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ToolListChangedNotificationSchema } from "@modelcontextprotocol/sdk/types.js";
import type { CommandDescriptor } from "../src/commandDescriptor.js";
import { ChannelError } from "../src/channelClient.js";
import { createMcpServer, CommandGateway, type McpServerOptions } from "../src/server.js";
import { fixturePath } from "./helpers/fakeWindow.js";

/** Вызов команды, записанный подделкой шлюза. */
interface RecordedCall {
	commandId: string;
	args: unknown[] | undefined;
	projectPath: string | undefined;
}

/** Подделка источника команд: отдаёт заданный список и записывает вызовы. */
class FakeGateway implements CommandGateway {
	public readonly calls: RecordedCall[] = [];
	public listCalls = 0;

	constructor(
		private readonly descriptors: CommandDescriptor[],
		private readonly result: unknown = { success: true, exitCode: 0, stdout: "готово", stderr: "" },
		private readonly listFailures = 0,
		private readonly failure = "расширение недоступно",
		private readonly failureCode?: string
	) {}

	public async listCommandDescriptors(): Promise<CommandDescriptor[]> {
		this.listCalls += 1;
		if (this.listCalls <= this.listFailures) {
			throw this.failureCode === undefined ? new Error(this.failure) : new ChannelError(this.failure, this.failureCode);
		}
		return this.descriptors;
	}

	public async executeCommand(
		commandId: string,
		args: unknown[] | undefined,
		projectPath: string | undefined
	): Promise<unknown> {
		this.calls.push({ commandId, args, projectPath });
		return this.result;
	}
}

/**
 * В окне VS Code с проектом 1C:Конфигуратор взять MCP_1C_WINDOW из getMcpWindow().
 * Из ответа listCommands по IPC сохранить cf.loadIncrement и cfe.loadIncrement.
 */
const incrementalLoads: CommandDescriptor[] = JSON.parse(readFileSync(fixturePath("incremental-loads.json"), "utf8"));

const DESCRIPTORS: CommandDescriptor[] = [
	{
		id: "1c-platform-tools.test.xunit",
		title: "XUnit тесты",
		category: "1C: Тестирование",
		supportsWait: true,
	},
	...incrementalLoads,
	{
		id: "1c-platform-tools.run.designer",
		title: "Запустить Конфигуратор",
		category: "1C: Запуск",
		supportsWait: false,
	},
];

/** Поднимает сервер с подделкой шлюза и подключает к нему клиента MCP. */
async function connect(gateway: CommandGateway, options?: McpServerOptions): Promise<Client> {
	const server = await createMcpServer(gateway, "1.2.3", options);
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	const client = new Client({ name: "test", version: "1" });
	await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
	return client;
}

describe("createMcpServer", () => {
	it("на каждую команду расширения приходится инструмент", async () => {
		const client = await connect(new FakeGateway(DESCRIPTORS));
		const { tools } = await client.listTools();

		assert.strictEqual(tools.length, DESCRIPTORS.length + 1);
		assert.ok(tools.some((tool) => tool.name === "test_xunit"));
		assert.ok(tools.some((tool) => tool.name === "onec_platform_tools_status"));
		await client.close();
	});

	it("схема инструмента содержит только применимые параметры", async () => {
		const client = await connect(new FakeGateway(DESCRIPTORS));
		const { tools } = await client.listTools();

		const xunit = tools.find((tool) => tool.name === "test_xunit");
		const increment = tools.find((tool) => tool.name === "cf_loadInc");
		const xunitProps = Object.keys(xunit?.inputSchema.properties ?? {});
		const incrementProps = Object.keys(increment?.inputSchema.properties ?? {});

		assert.ok(xunitProps.includes("projectPath") && xunitProps.includes("wait"));
		assert.ok(!xunitProps.includes("sha"), "sha прогону тестов не нужен");
		assert.ok(incrementProps.includes("sha"));
		assert.ok(!increment?.inputSchema.required?.includes("sha"));
		await client.close();
	});

	it("путь проекта не обязателен", async () => {
		const client = await connect(new FakeGateway(DESCRIPTORS));
		const { tools } = await client.listTools();

		const required = tools.find((tool) => tool.name === "test_xunit")?.inputSchema.required ?? [];
		assert.ok(!required.includes("projectPath"), `projectPath оказался обязательным: ${required}`);
		await client.close();
	});

	it("параметры вызова доходят до команды расширения", async () => {
		const gateway = new FakeGateway(DESCRIPTORS);
		const client = await connect(gateway);

		await client.callTool({
			name: "cf_loadInc",
			arguments: { projectPath: "C:/work/erp", sha: "HEAD~1" },
		});

		assert.strictEqual(gateway.calls.length, 1);
		assert.strictEqual(gateway.calls[0].commandId, "1c-platform-tools.cf.loadIncrement");
		assert.strictEqual(gateway.calls[0].projectPath, "C:/work/erp");
		const flags = (gateway.calls[0].args?.[0] ?? {}) as Record<string, unknown>;
		assert.strictEqual(flags.sha, "HEAD~1");
		assert.strictEqual(flags.wait, true, "по умолчанию команда выполняется синхронно");
		await client.close();
	});

	it("до команды доходит каждый параметр из схемы инструмента", async () => {
		// Схема принимала параметры сеансов, цепочек и обновления БД, а до расширения
		// доходил только перечисленный вручную набор: агент задавал их вхолостую.
		const gateway = new FakeGateway(DESCRIPTORS);
		const client = await connect(gateway);

		await client.callTool({
			name: "cf_loadInc",
			arguments: { projectPath: "C:/work/erp", updateDb: true },
		});

		const flags = (gateway.calls[0].args?.[0] ?? {}) as Record<string, unknown>;
		assert.strictEqual(flags.updateDb, true, "параметр команды должен доходить до расширения");
		assert.ok(!("sha" in flags));
		assert.ok(!('projectPath' in flags), "projectPath адресует проект, а не команду");
		await client.close();
	});

	it("cfe_loadInc передаёт выбранные расширения и режим обновления БД", async () => {
		const gateway = new FakeGateway(DESCRIPTORS);
		const client = await connect(gateway);
		const extensions = ["МоёРасширение"];
		for (const updateDb of [true, false]) {
			await client.callTool({ name: "cfe_loadInc", arguments: { extensions, updateDb } });
			const call = gateway.calls.at(-1);
			assert.strictEqual(call?.commandId, "1c-platform-tools.cfe.loadIncrement");
			const flags = call.args?.[0] as Record<string, unknown>;
			assert.deepStrictEqual(flags.extensions, extensions);
			assert.strictEqual(flags.updateDb, updateDb);
		}
		await client.close();
	});

	it("команды схемы компоновки передают адрес и вложенные объекты без потерь", async () => {
		const gateway = new FakeGateway(["read", "apply", "query", "templateAdd"].map((name) => (
			{ id: `1c-platform-tools.dcs.${name}`, supportsWait: true }
		)));
		const client = await connect(gateway);
		const path = "src/cf/Reports/АнализПродаж/Templates/ОсновнаяСхема/Ext/Template.xml";
		const calls: Array<[string, Record<string, unknown>]> = [
			["read", { path, variant: "Основной" }],
			["apply", { path, op: "cf-dcs-add-parameter", params: { payload: { name: "Период", valueType: { types: ["xs:dateTime"] } } } }],
			["query", { action: "apply", path, dataSet: "Продажи", model: { queries: [{ fields: [{ name: "Сумма" }] }] }, eol: "\r\n", autofill: false }],
			["query", { action: "parse", text: "ВЫБРАТЬ 1" }],
			["templateAdd", { ownerPath: "src/cf/Reports/АнализПродаж.xml", name: "Схема", makeMain: true }],
		];
		try {
			const { tools } = await client.listTools();
			// Cursor отбрасывает весь список инструментов из-за propertyNames
			assert.ok(!JSON.stringify(tools).includes("propertyNames"));
			for (const [name, args] of calls) {
				const result = await client.callTool({ name: `dcs_${name}`, arguments: args });
				assert.notStrictEqual(result.isError, true, JSON.stringify(result.content));
			}
			assert.deepStrictEqual(
				gateway.calls.map(({ commandId, args }) => [commandId, args]),
				calls.map(([name, args]) => [`1c-platform-tools.dcs.${name}`, [{ wait: true, ...args }]])
			);
			for (const args of [{}, { path: "" }]) {
				assert.strictEqual((await client.callTool({ name: "dcs_read", arguments: args })).isError, true);
			}
			assert.strictEqual(gateway.calls.length, calls.length, "без path команда не вызывается");
		} finally {
			await client.close();
		}
	});

	it("сеанс YAxUnit передаёт один модуль, сохраняет отбор и отклоняет пустые параметры", async () => {
		const commandId = "1c-platform-tools.test.yaxunitSessionRun";
		const gateway = new FakeGateway([{ id: commandId, supportsWait: true }]);
		const client = await connect(gateway);
		const name = "test_yaxunitSessionRun";
		const projectPath = "C:/work/erp";
		const modulePath = "tests/cfe/tests/CommonModules/ТестыСкидки/Ext/Module.bsl";
		const methods = ["ОптоваяСкидка", "СкидкаНаКомплект"];
		try {
			for (const params of [{}, { modulePath: " " }, { modulePath, methods: [] },
				{ modulePath, methods: [" "] }, { modulePath, wait: false }]) {
				assert.strictEqual((await client.callTool({ name, arguments: params })).isError, true);
			}
			assert.deepStrictEqual(gateway.calls, []);
			await client.callTool({ name, arguments: { projectPath, modulePath, methods } });
			await client.callTool({ name, arguments: { modulePath } });
			assert.deepStrictEqual(gateway.calls, [
				{ commandId, args: [{ wait: true, modulePath, methods }], projectPath },
				{ commandId, args: [{ wait: true, modulePath }], projectPath: undefined },
			]);
		} finally {
			await client.close();
		}
	});

	it("опечатка в отборе или подмена профиля не запускает модуль YAxUnit", async () => {
		const gateway = new FakeGateway([{ id: "1c-platform-tools.test.yaxunitSessionRun", supportsWait: true }]);
		const client = await connect(gateway);
		const modulePath = "tests/cfe/tests/CommonModules/ТестыСкидки/Ext/Module.bsl";
		try {
			for (const params of [
				{ method: "ОптоваяСкидка" },
				{ settingsFile: "another.json" },
				{ methods: ["ОптоваяСкидка"], ibConnection: "/F./another" },
			]) {
				const result = await client.callTool({ name: "test_yaxunitSessionRun", arguments: { modulePath, ...params } });
				assert.strictEqual(result.isError, true);
			}
			assert.deepStrictEqual(gateway.calls, []);
		} finally {
			await client.close();
		}
	});

	it("вызовы сеанса Vanessa передают путь, сценарий и идентификатор прогона", async () => {
		const runId = "ee44af55-f5ee-42ad-9553-72f453b03f4a";
		const gateway = new FakeGateway([
			{ id: "1c-platform-tools.test.vanessaSessionRun", supportsWait: true },
			{ id: "1c-platform-tools.test.vanessaSessionStatus", supportsWait: true },
			{ id: "1c-platform-tools.test.vanessaSessionStop", supportsWait: true },
		], { success: true, exitCode: 0, stdout: "", stderr: "", data: { runId } });
		const client = await connect(gateway);
		try {
			const missing = await client.callTool({ name: "test_vanessaSessionRun", arguments: { featurePath: " " } });
			assert.strictEqual(missing.isError, true);
			for (const blank of ["", "  "]) {
				const invalid = await client.callTool({
					name: "test_vanessaSessionRun", arguments: { featurePath: "features/Валюты.feature", scenario: blank },
				});
				assert.strictEqual(invalid.isError, true);
				for (const name of ["test_vanessaSessionStatus", "test_vanessaSessionStop"]) {
					assert.strictEqual((await client.callTool({ name, arguments: { runId: blank } })).isError, true);
				}
			}
			assert.deepStrictEqual(gateway.calls, []);

			const run = await client.callTool({
				name: "test_vanessaSessionRun",
				arguments: { projectPath: "C:/work/erp", featurePath: "features/Валюты.feature", scenario: "Открытие списка валют" },
			});
			assert.notStrictEqual(run.isError, true);
			const background = await client.callTool({
				name: "test_vanessaSessionRun",
				arguments: { featurePath: "features/Валюты.feature", wait: false },
			});
			assert.notStrictEqual(background.isError, true);
			assert.ok(JSON.stringify(background.content).includes(runId));
			const status = await client.callTool({ name: "test_vanessaSessionStatus", arguments: { runId } });
			assert.notStrictEqual(status.isError, true);
			const stop = await client.callTool({ name: "test_vanessaSessionStop", arguments: { runId } });
			assert.notStrictEqual(stop.isError, true);
			assert.deepStrictEqual(gateway.calls, [
				{
					commandId: "1c-platform-tools.test.vanessaSessionRun",
					args: [{ wait: true, featurePath: "features/Валюты.feature", scenario: "Открытие списка валют" }],
					projectPath: "C:/work/erp",
				},
				{
					commandId: "1c-platform-tools.test.vanessaSessionRun",
					args: [{ wait: false, featurePath: "features/Валюты.feature" }],
					projectPath: undefined,
				},
				{ commandId: "1c-platform-tools.test.vanessaSessionStatus", args: [{ wait: true, runId }], projectPath: undefined },
				{ commandId: "1c-platform-tools.test.vanessaSessionStop", args: [{ wait: true, runId }], projectPath: undefined },
			]);
		} finally {
			await client.close();
		}
	});

	it("VA без ожидания сообщает отказ и не подтверждает запуск без runId", async () => {
		for (const result of [null, { success: true, exitCode: 0 }, { success: false, exitCode: -1, stderr: "INVALID_PARAMS" }]) {
			const gateway = new FakeGateway([{ id: "1c-platform-tools.test.vanessaSessionRun", supportsWait: true }], result);
			const client = await connect(gateway);
			try {
				const reply = await client.callTool({
					name: "test_vanessaSessionRun",
					arguments: { featurePath: "features/Валюты.feature", scenario: "Нет такого сценария", wait: false },
				});
				assert.strictEqual(reply.isError, true);
				assert.match(JSON.stringify(reply.content), result?.success === false ? /INVALID_PARAMS/ : /runId/);
			} finally {
				await client.close();
			}
		}
	});

	it("запрос к OData передаёт тело записи и параметры выборки команде", async () => {
		const gateway = new FakeGateway([
			{ id: "1c-platform-tools.odata.query", title: "Запрос к OData", category: "1С: OData", supportsWait: true },
		]);
		const client = await connect(gateway);

		await client.callTool({
			name: "odata_query",
			arguments: { resource: "Catalog_Номенклатура", method: "POST", body: '{"Description":"Стол"}', top: 1 },
		});

		const flags = (gateway.calls[0].args?.[0] ?? {}) as Record<string, unknown>;
		assert.strictEqual(gateway.calls[0].commandId, "1c-platform-tools.odata.query");
		assert.strictEqual(flags.body, '{"Description":"Стол"}');
		assert.strictEqual(flags.method, "POST");
		assert.strictEqual(flags.top, 1);
		await client.close();
	});

	it("схемы инструментов без конструкций, из-за которых Cursor отбрасывает список", async () => {
		// Cursor молча не принимает весь tools/list, если в схеме есть propertyNames
		// (z.record) или maximum 2^53 (int() в Zod 4): агенту остаётся пустой список
		const client = await connect(new FakeGateway([
			{ id: "1c-platform-tools.odata.query", supportsWait: true },
			{ id: "1c-platform-tools.odata.setup", supportsWait: true },
			...DESCRIPTORS,
		]));
		const { tools } = await client.listTools();
		const schemas = JSON.stringify(tools.map((tool) => tool.inputSchema));
		assert.ok(!schemas.includes("propertyNames"), "в схеме есть propertyNames");
		assert.ok(!schemas.includes("9007199254740991"), "в схеме есть maximum 2^53");
		await client.close();
	});

	it("команда без исхода не советует wait: true", async () => {
		const gateway = new FakeGateway(
			[{ id: "1c-platform-tools.server.start", title: "Запустить", category: "1С: Автономный сервер", supportsWait: false }],
			null
		);
		const client = await connect(gateway);
		const answer = await client.callTool({ name: "server_start", arguments: {} });
		const text = (answer.content as Array<{ text: string }>)[0].text;
		assert.doesNotMatch(text, /wait: true/);
		await client.close();
	});

	it("упавшие тесты помечают ответ как неуспешный", async () => {
		const failing = {
			success: true,
			exitCode: 0,
			stdout: "",
			stderr: "",
			tests: {
				total: 3, passed: 1, failed: 2, errors: 0, skipped: 0,
				reportPath: "build/out/junit", failedTests: ["Тест"],
			},
		};
		const client = await connect(new FakeGateway(DESCRIPTORS, failing));

		const result = await client.callTool({
			name: "test_xunit",
			arguments: { projectPath: "C:/work/erp" },
		});

		assert.strictEqual(result.isError, true);
		await client.close();
	});

	it("успешный прогон приходит без признака ошибки", async () => {
		const green = {
			success: true,
			exitCode: 0,
			stdout: "",
			stderr: "",
			tests: {
				total: 3, passed: 3, failed: 0, errors: 0, skipped: 0,
				reportPath: "build/out/junit", failedTests: [],
			},
		};
		const client = await connect(new FakeGateway(DESCRIPTORS, green));

		const result = await client.callTool({
			name: "test_xunit",
			arguments: { projectPath: "C:/work/erp" },
		});

		assert.notStrictEqual(result.isError, true);
		await client.close();
	});

	it("недоступное расширение оставляет заглушку вместо инструментов", async () => {
		const client = await connect(new FakeGateway(DESCRIPTORS, undefined, 1));
		const { tools } = await client.listTools();

		assert.deepStrictEqual(tools.map((tool) => tool.name), ["onec_platform_tools_status"]);
		await client.close();
	});

	it("заглушка регистрирует инструменты и остаётся в списке", async () => {
		const gateway = new FakeGateway(DESCRIPTORS, undefined, 1);
		const client = await connect(gateway);
		let changed = 0;
		client.setNotificationHandler(ToolListChangedNotificationSchema, () => {
			changed += 1;
		});

		const retry = await client.callTool({ name: "onec_platform_tools_status", arguments: {} });
		assert.notStrictEqual(retry.isError, true);

		const { tools } = await client.listTools();
		assert.ok(tools.some((tool) => tool.name === "test_xunit"), "инструменты появились");
		assert.ok(tools.some((tool) => tool.name === "onec_platform_tools_status"), "заглушка остаётся");
		assert.ok(changed > 0, "клиент получает notifications/tools/list_changed");
		await client.close();
	});

	it("пока окна нет, сервер ждёт его и регистрирует инструменты", async () => {
		const gateway = new FakeGateway(DESCRIPTORS, undefined, 2, "нет окна", "WINDOW_NOT_FOUND");
		const started = Date.now();
		const client = await connect(gateway, { windowWaitMs: 1_000, pollMs: 20 });

		assert.ok(Date.now() - started < 900, "ожидание не должно выйти за предел");
		assert.ok(gateway.listCalls >= 3);
		const { tools } = await client.listTools();
		assert.ok(tools.some((tool) => tool.name === "test_xunit"));
		assert.ok(tools.some((tool) => tool.name === "onec_platform_tools_status"));
		await client.close();
	});

	it("окно, появившееся после старта, добавляет инструменты", async () => {
		const gateway = new FakeGateway(DESCRIPTORS, undefined, 1, "нет окна", "WINDOW_NOT_FOUND");
		const client = await connect(gateway, { windowWaitMs: 0, pollMs: 20 });
		const started = Date.now();
		let names: string[] = [];
		while (Date.now() - started < 1000) {
			names = (await client.listTools()).tools.map((tool) => tool.name);
			if (names.includes("test_xunit")) {
				break;
			}
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		assert.ok(names.includes("test_xunit"));
		assert.ok(names.includes("onec_platform_tools_status"));
		await client.close();
	});

	it("другой отказ не ждёт окно", async () => {
		const started = Date.now();
		const client = await connect(
			new FakeGateway(DESCRIPTORS, undefined, 5, "Папка не доверенная", "WORKSPACE_NOT_TRUSTED"),
			{ windowWaitMs: 5_000, pollMs: 50 }
		);

		assert.ok(Date.now() - started < 1_000);
		const { tools } = await client.listTools();
		assert.deepStrictEqual(tools.map((tool) => tool.name), ["onec_platform_tools_status"]);
		await client.close();
	});

	it("имена инструментов не повторяются", async () => {
		const client = await connect(new FakeGateway(DESCRIPTORS));
		const { tools } = await client.listTools();

		const names = tools.map((tool) => tool.name);
		assert.strictEqual(new Set(names).size, names.length, `имена повторяются: ${names}`);
		await client.close();
	});
});

describe("createMcpServer: проекты окна", () => {
	const PROJECT_DESCRIPTORS: CommandDescriptor[] = [
		{ id: "1c-platform-tools.project.list", title: "Показать проекты 1С", category: "1С: Проект", supportsWait: true },
		{ id: "1c-platform-tools.project.select", title: "Сделать проект текущим", category: "1С: Проект", supportsWait: true },
	];

	it("выбор проекта требует root, projectPath у инструментов проектов нет", async () => {
		const client = await connect(new FakeGateway(PROJECT_DESCRIPTORS));
		const { tools } = await client.listTools();

		const select = tools.find((tool) => tool.name === "project_select");
		const list = tools.find((tool) => tool.name === "project_list");
		assert.deepStrictEqual(select?.inputSchema.required, ["root"]);
		assert.ok(!Object.keys(select?.inputSchema.properties ?? {}).includes("projectPath"));
		assert.deepStrictEqual(Object.keys(list?.inputSchema.properties ?? {}), ["wait"]);
		await client.close();
	});

	it("корень проекта доходит до команды выбора параметром команды", async () => {
		const gateway = new FakeGateway(PROJECT_DESCRIPTORS);
		const client = await connect(gateway);

		await client.callTool({ name: "project_select", arguments: { root: "C:/work/retail" } });

		assert.strictEqual(gateway.calls[0].commandId, "1c-platform-tools.project.select");
		assert.strictEqual(gateway.calls[0].projectPath, undefined);
		assert.deepStrictEqual(gateway.calls[0].args, [{ wait: true, root: "C:/work/retail" }]);
		await client.close();
	});

	it("инициализация проекта требует каталог в projectPath и передаёт его каналу", async () => {
		const gateway = new FakeGateway([
			...PROJECT_DESCRIPTORS,
			{ id: "1c-platform-tools.project.initialize", title: "Инициализировать проект", category: "1С: Проект", supportsWait: true },
			{ id: "1c-platform-tools.dependencies.initializePackagedef", title: "Инициализировать проект", category: "1С: Зависимости", supportsWait: true },
		]);
		const client = await connect(gateway);
		const { tools } = await client.listTools();

		for (const name of ["project_init", "deps_initPackagedef"]) {
			const tool = tools.find((item) => item.name === name);
			assert.deepStrictEqual(tool?.inputSchema.required, ["projectPath"], name);
			assert.deepStrictEqual(Object.keys(tool?.inputSchema.properties ?? {}).sort(), ["projectPath", "wait"], name);
		}
		await client.callTool({ name: "project_init", arguments: { projectPath: "C:/work/erp/поставка" } });

		assert.strictEqual(gateway.calls[0].commandId, "1c-platform-tools.project.initialize");
		assert.strictEqual(gateway.calls[0].projectPath, "C:/work/erp/поставка");
		assert.deepStrictEqual(gateway.calls[0].args, [{ wait: true }]);
		await client.close();
	});
});
