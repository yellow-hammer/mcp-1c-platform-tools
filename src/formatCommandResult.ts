/**
 * Преобразование результата команды расширения в строку для ответа MCP-инструмента.
 */

/**
 * Структурированный результат синхронного выполнения команды (wait: true).
 * Возвращается расширением 1c-platform-tools при выполнении операций в синхронном режиме.
 */
export interface StructuredCommandResult {
	/** Признак успешного завершения (exitCode === 0). */
	success: boolean;
	/** Код возврата процесса (0 = успех). */
	exitCode: number;
	/** Стандартный вывод процесса. */
	stdout?: string;
	/** Стандартный вывод ошибок процесса. */
	stderr?: string;
	/** Путь к итоговому артефакту (.epf, .cf, .cfe, отчёту и т.п.). */
	artifact?: string;
	/** Собранные файлы, когда команда собирает несколько объектов. */
	artifacts?: string[];
	/** ISO-строка времени начала операции. */
	startedAt?: string;
	/** ISO-строка времени окончания операции. */
	finishedAt?: string;
	/** Продолжительность операции в миллисекундах. */
	durationMs?: number;
	/** Ошибки синтакс-проверки (только для test_syntaxCheck). */
	errors?: StructuredSyntaxError[];
	/** Сводка прогона тестов по jUnit-отчёту (тестовые команды). */
	tests?: TestRunStats;
	/** Корень проекта, в котором выполнилась команда. */
	projectRoot?: string;
	/** Данные команды, например список проектов окна; приходят агенту целиком. */
	data?: unknown;
}

/**
 * Сводка прогона тестов, которую возвращает расширение по jUnit-отчёту.
 */
export interface TestRunStats {
	/** Всего тестов в отчёте. */
	total: number;
	/** Успешно пройдено. */
	passed: number;
	/** Упало (failure). */
	failed: number;
	/** Ошибки выполнения (error). */
	errors: number;
	/** Пропущено. */
	skipped: number;
	/** Файл или каталог отчёта. */
	reportPath: string;
	/** Имена упавших тестов (с ограничением количества). */
	failedTests: string[];
}

/**
 * Одна ошибка синтакс-проверки с привязкой к файлу и строке.
 */
export interface StructuredSyntaxError {
	/** Путь к файлу с ошибкой. */
	filepath: string;
	/** Путь по метаданным из отчёта (ОбщийМодуль.Имя.Модуль). */
	metadataPath?: string;
	/** Номер строки (если доступен). */
	line?: number;
	/** Номер столбца (если доступен). */
	column?: number;
	/** Уровень серьёзности. */
	severity?: "error" | "warning";
	/** Текст сообщения. */
	message: string;
	/** Режим проверки (ThinClient, Server, …). */
	mode?: string;
}

/**
 * Предел вывода процесса в ответе инструмента (символов на поток).
 * Лог сборки или прогона тестов доходит до сотен килобайт: целиком он вытесняет
 * из контекста агента всё остальное, а нужен из него хвост с ошибкой.
 */
const OUTPUT_LIMIT = 12_000;

/**
 * Обрезает длинный вывод процесса, оставляя хвост.
 *
 * @param text — вывод процесса
 * @returns вывод не длиннее предела, с пометкой об обрезке
 */
export function clampOutput(text: string): string {
	if (text.length <= OUTPUT_LIMIT) {
		return text;
	}
	const dropped = text.length - OUTPUT_LIMIT;
	const tail = text.slice(-OUTPUT_LIMIT);
	const fromLineBreak = tail.indexOf("\n");
	const aligned = fromLineBreak === -1 ? tail : tail.slice(fromLineBreak + 1);
	return `[начало вывода пропущено: ${dropped} символов]\n${aligned}`;
}

/**
 * Предел данных команды в ответе (символов).
 *
 * Данные - это сам результат (выборка OData, список проектов), поэтому они
 * режутся с конца, а не с начала, как вывод процесса. Расширение урезает
 * выборку по записям само, предел страхует от разрастания при форматировании.
 */
const DATA_LIMIT = 100_000;

/**
 * Форматирует данные команды: с отступами, а если так не помещаются - в одну строку.
 *
 * @param data — данные команды
 * @returns текст данных не длиннее предела, с пометкой об обрезке
 */
export function formatData(data: unknown): string {
	if (typeof data === "string") {
		return data.length <= DATA_LIMIT ? data : `${data.slice(0, DATA_LIMIT)}\n[конец данных пропущен: ${data.length - DATA_LIMIT} символов]`;
	}
	const pretty = JSON.stringify(data, null, 2) ?? "";
	if (pretty.length <= DATA_LIMIT) {
		return pretty;
	}
	const compact = JSON.stringify(data) ?? "";
	if (compact.length <= DATA_LIMIT) {
		return compact;
	}
	return `${compact.slice(0, DATA_LIMIT)}\n[конец данных пропущен: ${compact.length - DATA_LIMIT} символов]`;
}

/**
 * Определяет, является ли значение структурированным результатом команды.
 *
 * @param value — произвольное значение
 * @returns true, если value содержит поля success (boolean) и exitCode (number)
 */
function isStructuredResult(value: unknown): value is StructuredCommandResult {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const o = value as Record<string, unknown>;
	return typeof o.success === "boolean" && typeof o.exitCode === "number";
}

/**
 * Форматирует структурированный результат в читаемую строку для агента.
 *
 * @param r — структурированный результат выполнения команды
 * @returns многострочная строка с итогом, артефактом, выводом и ошибками
 */
function formatStructured(r: StructuredCommandResult): string {
	const lines: string[] = [];

	// Для прогонов тестов итог формируется по фактическому результату тестов,
	// а не по коду возврата процесса: «Успех» без данных о тестах вводил
	// агента в заблуждение.
	if (r.tests) {
		const t = r.tests;
		const green = t.failed === 0 && t.errors === 0 && t.total > 0;
		const passed = `${t.passed} из ${t.total}${t.skipped > 0 ? ` (пропущено: ${t.skipped})` : ""}`;
		if (!green) {
			lines.push(`Тесты не пройдены: упало ${t.failed}, ошибок ${t.errors}, успешно ${t.passed} из ${t.total}`);
		} else if (r.success) {
			lines.push(`Тесты пройдены: ${passed}`);
		} else {
			// Отчёт мог остаться неполным: прогон оборвался после записанных тестов
			lines.push(`Ошибка (exitCode: ${r.exitCode})`, `Тесты в отчёте прошли: ${passed}`);
		}
		lines.push(`Отчёт: ${t.reportPath}`);
		if (t.failedTests.length > 0) {
			lines.push("Упавшие тесты:");
			for (const name of t.failedTests) {
				lines.push(`  - ${name}`);
			}
		}
	} else if (r.success) {
		lines.push("Успех");
	} else {
		lines.push(`Ошибка (exitCode: ${r.exitCode})`);
	}

	if (r.artifacts && r.artifacts.length > 1) {
		lines.push("Артефакты:");
		for (const artifact of r.artifacts) {
			lines.push(`  - ${artifact}`);
		}
	} else if (r.artifact) {
		lines.push(`Артефакт: ${r.artifact}`);
	}

	if (r.projectRoot) {
		lines.push(`Проект: ${r.projectRoot}`);
	}

	if (r.durationMs != null) {
		lines.push(`Время выполнения: ${(r.durationMs / 1000).toFixed(1)} с`);
	}

	const stdout = r.stdout?.trim();
	if (stdout) {
		lines.push(`\nВывод:\n${clampOutput(stdout)}`);
	}

	const stderr = r.stderr?.trim();
	if (stderr) {
		lines.push(`\nСтандартный вывод ошибок:\n${clampOutput(stderr)}`);
	}

	if (r.data !== undefined && r.data !== null) {
		lines.push(`\nДанные:\n${formatData(r.data)}`);
	}

	if (r.errors && r.errors.length > 0) {
		lines.push(`\nОшибки (${r.errors.length}):`);
		for (const e of r.errors) {
			const loc = e.line != null
				? `:${e.line}${e.column != null ? `:${e.column}` : ""}`
				: "";
			const mode = e.mode ? ` [${e.mode}]` : "";
			lines.push(`  ${e.filepath}${loc} — ${e.message}${mode}`);
		}
	}

	return lines.join("\n");
}

/**
 * Определяет, закончилась ли команда неудачей.
 *
 * Ответ с таким признаком помечается isError, иначе клиент считает провал
 * обычным ответом: «Тесты не пройдены» ничем не отличается от «Успех».
 *
 * @param result — значение, возвращённое executeCommand
 * @returns true, если команда или прогон тестов завершились неудачей
 */
export function isFailedResult(result: unknown): boolean {
	if (!isStructuredResult(result)) {
		return false;
	}
	if (result.errors && result.errors.length > 0) {
		return true;
	}
	if (result.tests) {
		const t = result.tests;
		if (t.failed > 0 || t.errors > 0 || t.total === 0) {
			return true;
		}
	}
	return !result.success;
}

/**
 * Преобразует результат команды расширения в строку для ответа инструмента.
 *
 * Поддерживает три формата результата:
 * - структурированный { success, exitCode, stdout, stderr, artifact, errors } — возвращается при wait: true;
 * - строка — возвращается некоторыми командами напрямую;
 * - null/undefined — команда выполнена в UI-терминале без возврата данных.
 *
 * @param result — значение, возвращённое executeCommand
 * @param returnsOutcome — команда умеет возвращать исход при wait: true
 * @returns читаемая строка для агента
 */
export function formatCommandResult(result: unknown, returnsOutcome = true): string {
	if (result === undefined || result === null) {
		if (!returnsOutcome) {
			// Совет про wait: true такой команде не поможет: исход она не возвращает вовсе
			return "Команда запущена. Исход операции эта команда не возвращает: проверьте результат отдельным вызовом.";
		}
		return "Команда запущена в UI-терминале. Результат выполнения отображается в панели 1C: Platform Tools. Для получения структурированного вывода используйте параметр wait: true.";
	}

	if (typeof result === "string") {
		return result.trim() === "" ? "Выполнено." : clampOutput(result.trim());
	}

	if (isStructuredResult(result)) {
		return formatStructured(result);
	}

	if (typeof result === "object") {
		const o = result as Record<string, unknown>;
		if (typeof o.stdout === "string" && o.stdout.trim() !== "") {
			return o.stdout.trim();
		}
		if (typeof o.stderr === "string" && o.stderr.trim() !== "") {
			return o.stderr.trim();
		}
		if (typeof o.message === "string" && o.message.trim() !== "") {
			return o.message.trim();
		}
	}

	return "Выполнено.";
}
