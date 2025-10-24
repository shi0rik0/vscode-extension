import * as vscode from 'vscode'

// 定义一个枚举类型，用来表示导入语句的类型
// 有两种类型：import 和 from ... import ...
enum ImportType {
    IMPORT = 'IMPORT',
    FROM_IMPORT = 'FROM-IMPORT',
}

type ImportedName = {
    name: string // 原始名称 (e.g., 'os', 'sys', 'ItemA')
    alias: string | null // 别名 (e.g., 's' in 'import sys as s')
}

// 定义一个类型，用来存储解析后的导入语句
type ImportStatement = {
    fullText: string
    modules: ImportedName[]
    names: ImportedName[]
    type: ImportType
}

// 定义一个类型，用来表示规范化后的导入语句
type NormalizedImportStatement = {
    module: ImportedName
    names: ImportedName[]
    type: ImportType
}

export function pythonSortImports() {
    // 获得当前选中的文本
    const editor = vscode.window.activeTextEditor
    if (!editor) {
        vscode.window.showErrorMessage('No active editor found.')
        return
    }
    const selection = editor.selection
    const text = editor.document.getText(selection)

    const importStatements: string[] = []

    // 定义一个枚举类型，用来表示状态
    enum State {
        NORMAL,
        IN_PARENTHESES,
    }

    let state = State.NORMAL

    const currentImportStatement: string[] = []

    // 枚举每一行文本
    for (const line of text.split('\n')) {
        const trimmedLine = line.trim()
        if (trimmedLine === '') {
            continue
        }
        if (state === State.NORMAL) {
            if (trimmedLine.includes('(')) {
                currentImportStatement.push(trimmedLine)
                state = State.IN_PARENTHESES
            } else {
                importStatements.push(trimmedLine)
            }
        } else {
            currentImportStatement.push(trimmedLine)
            if (trimmedLine.endsWith(')')) {
                importStatements.push(currentImportStatement.join('\n'))
                currentImportStatement.length = 0
                state = State.NORMAL
            }
        }
    }

    const parsedImports: ImportStatement[] = []

    // 解析每一条导入语句
    for (const statement of importStatements) {
        if (statement.startsWith('import ')) {
            // 处理 import 语句
            // 首先去掉开头的 import 关键字
            const importBody = statement.slice('import '.length).trim()

            parsedImports.push({
                fullText: statement,
                modules: parseNames(importBody),
                names: [],
                type: ImportType.IMPORT,
            })
        } else if (statement.startsWith('from ')) {
            // 处理 from ... import ... 语句
            // 首先去掉开头的 from 关键字
            const fromBody = statement.slice('from '.length).trim()
            let [modulePart, importPart = ''] = fromBody
                .split(' import ')
                .map((s) => s.trim())
            if (importPart === '') {
                vscode.window.showErrorMessage(
                    `Invalid import statement: ${statement}`
                )
                return
            }
            if (importPart.startsWith('(') && importPart.endsWith(')')) {
                importPart = importPart.slice(1, -1).trim()
            }
            parsedImports.push({
                fullText: statement,
                modules: parseNames(modulePart),
                names: parseNames(importPart),
                type: ImportType.FROM_IMPORT,
            })
        } else {
            vscode.window.showErrorMessage(
                `Unsupported import statement: ${statement}`
            )
            return
        }
    }

    // 打印解析后的导入语句，方便调试
    console.log('Parsed Imports:', parsedImports)

    // 规范化导入语句
    const normalizedImports: NormalizedImportStatement[] = []

    for (const imp of parsedImports) {
        if (imp.type === ImportType.IMPORT) {
            for (const mod of imp.modules) {
                normalizedImports.push({
                    module: mod,
                    names: [],
                    type: ImportType.IMPORT,
                })
            }
        } else if (imp.type === ImportType.FROM_IMPORT) {
            normalizedImports.push({
                module: imp.modules[0],
                names: [...imp.names].sort((a, b) =>
                    a.name.localeCompare(b.name)
                ),
                type: ImportType.FROM_IMPORT,
            })
        }
    }

    // 将 normalizedImports 按照模块名排序，如果模块名相同，import 语句排在前面
    normalizedImports.sort((a, b) => {
        if (a.module.name < b.module.name) {
            return -1
        } else if (a.module.name > b.module.name) {
            return 1
        } else {
            // 如果模块名相同，按照 import 语句的类型排序，IMPORT 在前，FROM_IMPORT 在后
            return a.type === ImportType.IMPORT ? -1 : 1
        }
    })

    // 将规范化后的导入语句转化为字符串
    const outputLines: string[] = normalizedImports.map(importStatementToString)

    // 替换选中的文本
    editor.edit((editBuilder) => {
        editBuilder.replace(selection, outputLines.join('\n'))
    })
}

function parseNames(s: string): ImportedName[] {
    if (s.startsWith('(') && s.endsWith(')')) {
        s = s.slice(1, -1).trim()
    }
    const names: ImportedName[] = []
    for (let namePart of s.split(',')) {
        namePart = namePart.trim()
        if (namePart.includes(' as ')) {
            const [name, alias] = namePart.split(' as ').map((s) => s.trim())
            names.push({ name, alias })
        } else {
            names.push({ name: namePart, alias: null })
        }
    }
    return names
}

// 定义一个函数，用来将 NormalizedImportStatement 转换回字符串
function importStatementToString(imp: NormalizedImportStatement): string {
    if (imp.type === ImportType.IMPORT) {
        const s = `import ${imp.module.name}`
        if (imp.module.alias) {
            return `${s} as ${imp.module.alias}`
        }
        return s
    } else if (imp.type === ImportType.FROM_IMPORT) {
        return `from ${imp.module.name} import ${imp.names
            .map((n) => (n.alias ? `${n.name} as ${n.alias}` : n.name))
            .join(', ')}`
    }
    throw new Error(`Unsupported import statement: ${JSON.stringify(imp)}`)
}
