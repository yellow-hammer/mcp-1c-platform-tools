/**
 * Схемы параметров инструментов: набор полей зависит от команды.
 *
 * Единая схема на все инструменты давала агенту одиннадцать параметров даже
 * там, где применим один: sha у прогона тестов, frameworks у сборки. Лишние
 * поля не только занимают контекст, но и провоцируют неверные вызовы.
 */
import { z } from "zod";

/** Параметры, общие для всех инструментов. */
const commonShape = {
	projectPath: z
		.string()
		.optional()
		.describe(
			"Корень проекта: каталог с packagedef. Без параметра команда выполняется в текущем проекте окна, " +
			"относительный путь считается от него. Текущий проект параметр не меняет"
		),
	wait: z
		.boolean()
		.optional()
		.default(true)
		.describe(
			"Ждать завершения операции и вернуть результат: успех, вывод, сводку тестов. " +
			"По умолчанию true. wait: false запускает команду в терминале VS Code и " +
			"возвращает управление сразу, исход остаётся неизвестен."
		),
} as const;

/** Настройки прогона: применимы к командам из SETTINGS_COMMANDS. */
const settingsShape = {
	settingsFile: z
		.string()
		.optional()
		.describe("Путь к файлу настроек vanessa-runner относительно projectPath. По умолчанию используется активный профиль проекта"),
	ibConnection: z
		.string()
		.optional()
		.describe("Явная строка подключения к ИБ. Если не задана, берётся из настроек проекта"),
} as const;

const shaShape = {
	sha: z
		.string()
		.optional()
		.describe("SHA предыдущей загрузки для vanessa-runner 2.x с обновлением БД. Пустая строка запускает полную загрузку"),
} as const;

/** Команды тестовых расширений: отбор такой же, как у расширений решения. */
const TEST_EXTENSION_COMMANDS = [
	"1c-platform-tools.test.loadExtensions",
	"1c-platform-tools.test.compileExtensions",
	"1c-platform-tools.test.dumpExtensions",
	"1c-platform-tools.test.decompileExtensions",
];

const extensionsShape = {
	extensions: z
		.array(z.string())
		.optional()
		.describe("Расширения: имя каталога, путь от корня рабочей области или имя из метаданных. Без параметра берётся сохранённый выбор проекта"),
} as const;

/** Каталоги расширений из базы: тот же выбор, что у остальных команд расширений. */
const initializeExtensionsShape = {
	extensions: z
		.array(z.string())
		.optional()
		.describe("Имена расширений в базе. Без параметра берётся сохранённый выбор проекта"),
} as const;

const profileShape = {
	profile: z
		.string()
		.optional()
		.describe("Профиль запуска: идентификатор (dev), имя файла настроек (env.dev.json) или подпись"),
} as const;

const environmentShape = {
	environment: z
		.string()
		.optional()
		.describe("Окружение запуска: имя (ci) или файл (.env.ci); пустая строка - по умолчанию, только общие .env и .env.local"),
} as const;

const frameworksShape = {
	frameworks: z
		.array(z.string())
		.optional()
		.describe(
			"Включаемые тестовые фреймворки: vanessa, xunit, yaxunit, onescript, onebdd. " +
			"Остальные выключаются"
		),
} as const;

const enterpriseShape = {
	execute: z
		.string()
		.optional()
		.describe("Путь к внешней обработке или отчёту (.epf, .erf) для запуска в Предприятии"),
	command: z
		.string()
		.optional()
		.describe("Строка параметров запуска /C для внешней обработки"),
} as const;

/** Прогон в открытом сеансе Vanessa Automation. */
const vanessaSessionRunShape = {
	wait: commonShape.wait.describe(
		"По умолчанию true. Для отладки передайте false, сохраните runId из ответа и проверьте результат через test_vanessaSessionStatus"
	),
	featurePath: z
		.string()
		.trim()
		.min(1)
		.describe("Файл .feature: относительно projectPath или абсолютный. Каталог не принимается"),
	scenario: z
		.string()
		.trim()
		.min(1, "Укажите имя сценария или уберите scenario для запуска файла целиком")
		.optional()
		.describe(
			"Точное имя сценария с учётом регистра. Перед сценарием выполняется Контекст файла. Для всего файла не передавайте scenario"
		),
} as const;

/** Статус и остановка относятся к последнему прогону выбранного сеанса VA. */
const vanessaRunIdShape = {
	runId: z
		.string()
		.trim()
		.min(1, "Укажите runId из ответа test_vanessaSessionRun")
		.optional()
		.describe("Идентификатор из test_vanessaSessionRun. При несовпадении команда отклоняется. Без поля выбирается последний прогон"),
} as const;

/** Код допуска: нужен запрету начала сеансов и его снятию. */
const sessionAccessShape = {
	accessCode: z
		.string()
		.optional()
		.describe("Код допуска: с ним можно войти в базу, где начало сеансов запрещено"),
} as const;

/** Запрет начала сеансов: сообщение, код допуска и время блокировки. */
const sessionLockShape = {
	...sessionAccessShape,
	lockMessage: z
		.string()
		.optional()
		.describe("Сообщение пользователю при попытке начать сеанс в заблокированной базе"),
	lockStart: z
		.string()
		.optional()
		.describe("Время начала блокировки, например 2040-12-31T23:59:59 (только vanessa-runner 2.x)"),
	lockEnd: z
		.string()
		.optional()
		.describe("Время окончания блокировки (только vanessa-runner 2.x)"),
} as const;

/** Отбор сеансов: общий для завершения, проверки отсутствия и списка. */
const sessionFilterShape = {
	sessionFilter: z
		.string()
		.optional()
		.describe("Отбор сеансов, например appid=Designer|name=Администратор; значения через точку с запятой"),
	sessionFilterMode: z
		.string()
		.optional()
		.describe("Режим отбора: ONLY, OFF, EXCEPT; DEFAULT и ALL - только vanessa-runner 2.x"),
} as const;

/** Завершение сеансов: блокировка и ожидание завершения. */
const sessionKillShape = {
	...sessionFilterShape,
	keepSessionsUnlocked: z
		.boolean()
		.optional()
		.describe("Не запрещать начало новых сеансов при их завершении"),
	sessionRetry: z
		.number()
		.optional()
		.describe("Число попыток добить зависшие сеансы, по умолчанию 3 (только vanessa-runner 3.x)"),
	sessionTimeout: z
		.number()
		.optional()
		.describe("Ожидание завершения сеансов в секундах; при нём число попыток не используется (только vanessa-runner 3.x)"),
} as const;

/** Проверка отсутствия сеансов: отбор и ожидание. */
const sessionClosedShape = {
	...sessionFilterShape,
	sessionTimeout: z
		.number()
		.optional()
		.describe("Ждать освобождения базы столько секунд, проверяя каждые 3 секунды (только vanessa-runner 3.x)"),
} as const;

/** Список сеансов: отбор и вывод соединений. */
const sessionListShape = {
	...sessionFilterShape,
	sessionConnections: z
		.boolean()
		.optional()
		.describe("Дополнительно показать соединения информационной базы, включая зависшие без сеанса"),
} as const;

/** Запись более новых минимумов зависимостей в packagedef. Пакеты не ставит. */
const upgradeShape = {
	dependencyTarget: z
		.enum(["latest", "minor", "patch"])
		.describe(
			"Какие версии записать в packagedef: latest, minor или patch. " +
			"Без параметра команда не выполняется. Пакеты не ставит, после неё нужна установка зависимостей"
		),
	packageName: z
		.string()
		.optional()
		.describe("Ограничить обновление минимума одним пакетом"),
} as const;

/** Запуск цепочки шагов из .1cpt/pipelines.json. */
const pipelineShape = {
	pipeline: z
		.string()
		.describe(
			"Идентификатор или название цепочки из .1cpt/pipelines.json. " +
			"Без него команда не выполняется: выбирать цепочку за пользователя нельзя"
		),
	profile: z
		.string()
		.optional()
		.describe(
			"Профиль запуска на этот прогон вместо выбранного в редакторе: идентификатор (dev) или имя файла настроек. " +
			"Шаги со своим профилем в пайплайне его сохраняют"
		),
	environment: z
		.string()
		.optional()
		.describe(
			"Окружение на этот прогон вместо выбранного в редакторе: имя (ci) или файл (.env.ci); пустая строка - по умолчанию. " +
			"Шаги со своим окружением в пайплайне его сохраняют"
		),
} as const;

/** Выбор текущего проекта окна. */
const projectSelectShape = {
	root: z
		.string()
		.describe("Корень проекта из ответа project_list: абсолютный путь каталога с packagedef"),
} as const;

/** Инициализация проекта: projectPath указывает каталог, в котором создаётся packagedef. */
const INITIALIZE_COMMANDS = [
	"1c-platform-tools.project.initialize",
	"1c-platform-tools.dependencies.initializePackagedef",
];

const initializeShape = {
	projectPath: z
		.string()
		.describe(
			"Каталог, в котором создать packagedef: папка рабочей области или каталог из candidates ответа project_list, " +
			"в том числе внутри проекта. Относительный путь считается от текущего проекта"
		),
} as const;

/** Команды окна: список проектов и выбор текущего, projectPath к ним не применяется. */
const WINDOW_COMMANDS = [
	"1c-platform-tools.project.list",
	"1c-platform-tools.project.select",
];

/** Команды загрузки: применение загруженного к конфигурации БД задаётся вызовом. */
const LOAD_COMMANDS = [
	"1c-platform-tools.cf.load",
	"1c-platform-tools.cf.loadFile",
	"1c-platform-tools.cf.loadByList",
	"1c-platform-tools.cf.loadIncrement",
	"1c-platform-tools.cfe.load",
	"1c-platform-tools.cfe.loadIncrement",
];

const updateDbShape = {
	updateDb: z
		.boolean()
		.optional()
		.describe(
			"Обновить конфигурацию БД (UpdateDBCfg) тем же запуском после загрузки. " +
			"Без параметра загрузка выполняется без обновления, если в настройках проекта не задано иное"
		),
} as const;

/** Команды сборки и выгрузки в файл: путь результата задаётся вызовом. */
const OUTPUT_COMMANDS = [
	"1c-platform-tools.cf.compile",
	"1c-platform-tools.cf.unload",
	"1c-platform-tools.cf.makeDist",
	"1c-platform-tools.cfe.compile",
	"1c-platform-tools.cfe.unload",
	"1c-platform-tools.epf.compileProcessor",
	"1c-platform-tools.epf.compileReport",
];

const outputShape = {
	outputDirectory: z
		.string()
		.optional()
		.describe(
			"Каталог результата: относительно projectPath или абсолютный. Без параметра - каталог сборки проекта. " +
			"Переменные те же, что у outputName"
		),
	outputName: z
		.string()
		.optional()
		.describe(
			"Имя файла без расширения, расширение ставится по типу файла. Переменные: ${name} (имя в метаданных), " +
			"${folder} (каталог исходного кода), ${version} (версия конфигурации или расширения из исходного кода), " +
			"${gitBranch}. Когда объектов несколько, имя без переменных даёт им один файл, и команда не запускается"
		),
} as const;

/** Запрос к стандартному интерфейсу OData. */
const ODATA_QUERY_COMMAND = "1c-platform-tools.odata.query";

/** Состав стандартного интерфейса OData. */
const ODATA_SETUP_COMMAND = "1c-platform-tools.odata.setup";

const odataQueryShape = {
	resource: z
		.string()
		.describe(
			"Ресурс относительно odata/standard.odata/: набор (Catalog_Номенклатура), элемент (Catalog_Номенклатура(guid'…')), " +
			"свойство или $metadata. Параметры запроса можно дописать после ?"
		),
	method: z
		.enum(["GET", "POST", "PUT", "PATCH", "DELETE"])
		.optional()
		.describe(
			"Метод HTTP, по умолчанию GET. POST создаёт, PATCH меняет переданные поля, PUT заменяет элемент целиком " +
			"(поля не из body сбрасываются), DELETE удаляет: " +
			"только по явной просьбе пользователя"
		),
	url: z
		.string()
		.optional()
		.describe(
			"Адрес своей публикации ИБ (IIS, Apache): корень публикации, например http://srv/base. " +
			"Без параметра запрос идёт в автономный сервер проекта"
		),
	filter: z.string().optional().describe("Отбор $filter, например Description eq 'Стол'"),
	select: z.string().optional().describe("Поля $select через запятую, например Ref_Key,Description"),
	expand: z.string().optional().describe("Связанные данные $expand"),
	orderby: z.string().optional().describe("Сортировка $orderby, например Description desc"),
	// Без int(): Zod 4 пишет в схему maximum 2^53, такие схемы Cursor отбрасывает целиком
	top: z.number().min(0).optional().describe("Число записей $top, целое. Без него из набора читаются первые 100 записей и общее число"),
	skip: z.number().min(0).optional().describe("Пропуск записей $skip, целое"),
	// Строка, а не запись: z.record даёт в схеме propertyNames, и Cursor отбрасывает весь список инструментов
	body: z
		.string()
		.optional()
		.describe('Тело POST, PATCH и PUT: JSON объекта с полями, например {"Description":"Стол"}'),
	settingsFile: z
		.string()
		.optional()
		.describe("Файл настроек профиля, из которого берутся db-user и db-pwd. По умолчанию активный профиль"),
} as const;

const odataSetupShape = {
	include: z
		.array(z.string())
		.optional()
		.describe(
			"Включить объекты в состав: полное имя (Справочник.Номенклатура) или имя набора OData (Catalog_Номенклатура). " +
			"Остальной состав не меняется"
		),
	exclude: z
		.array(z.string())
		.optional()
		.describe("Исключить объекты из состава, имена как у include. Остальной состав не меняется"),
	available: z
		.boolean()
		.optional()
		.describe("Добавить к ответу объекты проекта вне состава (имена наборов OData): их можно включить через include"),
} as const;

/** Файл схемы компоновки: адрес для чтения, проверки и правок. */
const dcsPathShape = {
	path: z
		.string()
		.min(1)
		.describe(
			"Файл содержимого макета: Templates/<Имя>/Ext/Template.xml выгрузки конфигуратора или Template.dcs проекта EDT, " +
			"либо описание макета рядом с ним. Относительный путь считается от корня проекта"
		),
} as const;

/** Владелец и имя макета со схемой компоновки. */
const dcsTemplateShape = {
	ownerPath: z
		.string()
		.min(1)
		.describe(
			"Описание владельца макета: XML объекта выгрузки конфигуратора или .mdo проекта EDT, " +
			"для общего макета Configuration.xml или Configuration.mdo. Относительный путь считается от корня проекта"
		),
	name: z.string().min(1).describe("Имя макета"),
} as const;

/**
 * Параметры команд схемы компоновки данных.
 *
 * Вложенные объекты описаны через looseObject: z.object отбросил бы их поля,
 * а z.record даёт propertyNames, из-за которого Cursor отбрасывает весь список инструментов.
 */
const DCS_SHAPES: Record<string, ToolParamsShape> = {
	"1c-platform-tools.dcs.read": {
		...dcsPathShape,
		variant: z
			.string()
			.min(1)
			.optional()
			.describe("Имя варианта настроек: в ответе будут его настройки. Без параметра возвращается список вариантов"),
	},
	"1c-platform-tools.dcs.apply": {
		path: dcsPathShape.path.describe(
			`${dcsPathShape.path.description}. Для cf-dcs-template-add и cf-dcs-template-remove это описание владельца макета`
		),
		op: z
			.string()
			.min(1)
			.describe("Операция правки, например cf-dcs-add-parameter. На неизвестную операцию команда отвечает списком доступных"),
		params: z
			.looseObject({})
			.optional()
			.describe(
				"Поля операции, например {\"name\":\"Период\",\"payload\":{…}}. " +
				"Если полей не хватает, отказ перечисляет нужные"
			),
	},
	"1c-platform-tools.dcs.validate": dcsPathShape,
	"1c-platform-tools.dcs.typeDictionary": dcsPathShape,
	"1c-platform-tools.dcs.query": {
		action: z
			.enum(["parse", "build", "apply"])
			.describe(
				"parse разбирает text или запрос набора (path и dataSet), build собирает текст по model, " +
				"apply записывает text или model в набор (path и dataSet)"
			),
		path: dcsPathShape.path
			.optional()
			.describe(`${dcsPathShape.path.description}. Нужен для apply и для parse без text`),
		dataSet: z
			.string()
			.min(1)
			.optional()
			.describe("Набор-запрос схемы: имя или путь «Объединение/Дочерний». Нужен для apply и для parse без text"),
		text: z.string().optional().describe("Текст запроса для parse или apply. В apply передаётся либо text, либо model"),
		model: z.looseObject({}).optional().describe("Модель запроса из ответа parse: для build или apply"),
		autofill: z
			.boolean()
			.optional()
			.describe("Для apply: заполнить поля набора по запросу. Без параметра действует настройка автозаполнения набора"),
		lang: z.enum(["ru", "en"]).optional().describe("Язык ключевых слов в тексте, собранном по model"),
		eol: z.enum(["\n", "\r\n"]).optional().describe("Перевод строки в тексте, собранном по model"),
	},
	"1c-platform-tools.dcs.templateAdd": {
		...dcsTemplateShape,
		makeMain: z.boolean().optional().describe("Назначить макет основной схемой компоновки отчёта"),
	},
	"1c-platform-tools.dcs.templateRemove": dcsTemplateShape,
};

/**
 * Команды, которые читают и settingsFile, и ibConnection: запускают vanessa-runner
 * либо ищут по этим значениям открытый сеанс Vanessa Automation.
 */
const SETTINGS_COMMANDS = [
	"1c-platform-tools.infobase.create",
	"1c-platform-tools.infobase.updateDb",
	"1c-platform-tools.infobase.runUpdateHandlers",
	"1c-platform-tools.infobase.blockExternalResources",
	"1c-platform-tools.infobase.dumpDt",
	"1c-platform-tools.infobase.restoreDt",
	"1c-platform-tools.infobase.initFromSrc",
	"1c-platform-tools.cf.load",
	"1c-platform-tools.cf.loadIncrement",
	"1c-platform-tools.cf.loadByList",
	"1c-platform-tools.cf.loadFile",
	"1c-platform-tools.cf.dump",
	"1c-platform-tools.cf.dumpIncrement",
	"1c-platform-tools.cf.unload",
	"1c-platform-tools.cf.makeDist",
	"1c-platform-tools.cf.compile",
	"1c-platform-tools.cf.decompile",
	"1c-platform-tools.cfe.initializeFromIb",
	"1c-platform-tools.cfe.load",
	"1c-platform-tools.cfe.loadIncrement",
	"1c-platform-tools.cfe.loadByList",
	"1c-platform-tools.cfe.loadFile",
	"1c-platform-tools.cfe.dump",
	"1c-platform-tools.cfe.dumpIncrement",
	"1c-platform-tools.cfe.unload",
	"1c-platform-tools.cfe.compile",
	"1c-platform-tools.cfe.decompile",
	"1c-platform-tools.cfe.updateDb",
	"1c-platform-tools.epf.compileProcessor",
	"1c-platform-tools.epf.decompileProcessor",
	"1c-platform-tools.epf.compileReport",
	"1c-platform-tools.epf.decompileReport",
	"1c-platform-tools.epf.run",
	"1c-platform-tools.run.enterprise",
	"1c-platform-tools.run.designer",
	"1c-platform-tools.odata.setup",
	"1c-platform-tools.syntaxCheck.run",
	"1c-platform-tools.session.lock",
	"1c-platform-tools.session.unlock",
	"1c-platform-tools.session.kill",
	"1c-platform-tools.session.checkClosed",
	"1c-platform-tools.session.lockJobs",
	"1c-platform-tools.session.unlockJobs",
	"1c-platform-tools.test.xunit",
	"1c-platform-tools.test.vanessa",
	"1c-platform-tools.test.yaxunit",
	"1c-platform-tools.test.addYaxunit",
	"1c-platform-tools.test.addVanessaMcp",
	"1c-platform-tools.test.compileEpf",
	"1c-platform-tools.test.decompileEpf",
	"1c-platform-tools.test.vanessaSessionStart",
	"1c-platform-tools.test.vanessaSessionRun",
	"1c-platform-tools.test.vanessaSessionStatus",
	"1c-platform-tools.test.vanessaSessionStop",
	...TEST_EXTENSION_COMMANDS,
];

/** Команды без строки подключения: проверке EDT база не нужна, список сеансов есть только в 3.x, где базу задаёт профиль. */
const SETTINGS_FILE_ONLY_COMMANDS = [
	"1c-platform-tools.test.validateEdt",
	"1c-platform-tools.session.list",
];

/** Команда со своим файлом настроек: переданный settingsFile она заменяет файлом инициализации. */
const INITIALIZE_DATA_COMMAND = "1c-platform-tools.infobase.initialize";

/** Заимствование выбирает расширение в окне: отбор из вызова не читает. */
const BORROW_OBJECT_COMMAND = "1c-platform-tools.cfe.borrowObject";

/** Схема параметров инструмента: общие поля плюс применимые к команде. */
export type ToolParamsShape = Record<string, z.ZodTypeAny>;

const YAXUNIT_SESSION_COMMAND = "1c-platform-tools.test.yaxunitSessionRun";

/** Не даём опечатке в отборе превратить запуск одного метода в запуск всего модуля. */
export function inputSchemaForCommand(commandId: string) {
	const shape = paramsForCommand(commandId);
	return commandId === YAXUNIT_SESSION_COMMAND ? z.strictObject(shape) : z.object(shape);
}

/**
 * Собирает схему параметров под конкретную команду расширения.
 *
 * @param commandId — идентификатор команды (1c-platform-tools.test.xunit)
 * @returns поля схемы инструмента
 */
export function paramsForCommand(commandId: string): ToolParamsShape {
	if (WINDOW_COMMANDS.includes(commandId)) {
		return commandId === "1c-platform-tools.project.select"
			? { wait: commonShape.wait, ...projectSelectShape }
			: { wait: commonShape.wait };
	}

	if (INITIALIZE_COMMANDS.includes(commandId)) {
		return { ...initializeShape, wait: commonShape.wait };
	}

	// Запросу к OData нужен только файл профиля с учётной записью: база задаётся адресом публикации
	if (commandId === ODATA_QUERY_COMMAND) {
		return { ...commonShape, ...odataQueryShape };
	}

	if (commandId === YAXUNIT_SESSION_COMMAND) {
		return {
			projectPath: commonShape.projectPath,
			wait: z.literal(true).optional().default(true).describe("Дождаться результата YAxUnit"),
			modulePath: z.string().trim().min(1).describe("Путь к Module.bsl общего модуля тестов относительно корня проекта"),
			methods: z.array(z.string().trim().min(1)).min(1).optional()
				.describe("Имена процедур без имени модуля. Без этого параметра выполняется весь модуль"),
		};
	}

	const shape: ToolParamsShape = { ...commonShape, ...DCS_SHAPES[commandId] };

	if (SETTINGS_COMMANDS.includes(commandId)) {
		Object.assign(shape, settingsShape);
	}
	if (SETTINGS_FILE_ONLY_COMMANDS.includes(commandId)) {
		shape.settingsFile = settingsShape.settingsFile;
	}
	if (commandId === INITIALIZE_DATA_COMMAND) {
		shape.ibConnection = settingsShape.ibConnection;
	}
	if (commandId === "1c-platform-tools.cf.loadIncrement") {
		Object.assign(shape, shaShape);
	}
	if (LOAD_COMMANDS.includes(commandId)) {
		Object.assign(shape, updateDbShape);
	}
	if (OUTPUT_COMMANDS.includes(commandId)) {
		Object.assign(shape, outputShape);
	}
	if (commandId === "1c-platform-tools.cfe.initializeFromIb") {
		Object.assign(shape, initializeExtensionsShape);
	} else if (
		(commandId.startsWith("1c-platform-tools.cfe.") && commandId !== BORROW_OBJECT_COMMAND) ||
		TEST_EXTENSION_COMMANDS.includes(commandId)
	) {
		Object.assign(shape, extensionsShape);
	}
	if (commandId === "1c-platform-tools.env.selectProfile") {
		Object.assign(shape, profileShape);
	}
	if (commandId === "1c-platform-tools.env.selectEnvironment") {
		Object.assign(shape, environmentShape);
	}
	if (commandId === "1c-platform-tools.test.configure") {
		Object.assign(shape, frameworksShape);
	}
	if (commandId === "1c-platform-tools.test.vanessaSessionRun") {
		Object.assign(shape, vanessaSessionRunShape);
	}
	if (commandId === "1c-platform-tools.test.vanessaSessionStatus" || commandId === "1c-platform-tools.test.vanessaSessionStop") {
		Object.assign(shape, vanessaRunIdShape);
	}
	// Обработку и строку /C принимают и запуск Предприятия, и запуск обработки
	if (commandId === "1c-platform-tools.run.enterprise" || commandId === "1c-platform-tools.epf.run") {
		Object.assign(shape, enterpriseShape);
	}
	if (commandId === "1c-platform-tools.session.lock") {
		Object.assign(shape, sessionLockShape);
	}
	if (commandId === "1c-platform-tools.session.unlock") {
		Object.assign(shape, sessionAccessShape);
	}
	if (commandId === "1c-platform-tools.session.kill") {
		Object.assign(shape, sessionKillShape);
	}
	if (commandId === "1c-platform-tools.session.checkClosed") {
		Object.assign(shape, sessionClosedShape);
	}
	if (commandId === "1c-platform-tools.session.list") {
		Object.assign(shape, sessionListShape);
	}
	if (commandId === "1c-platform-tools.pipelines.run") {
		Object.assign(shape, pipelineShape);
	}
	if (commandId === "1c-platform-tools.dependencies.upgrade") {
		Object.assign(shape, upgradeShape);
	}
	if (commandId === ODATA_SETUP_COMMAND) {
		Object.assign(shape, odataSetupShape);
	}

	return shape;
}
