# Demo 前端结构

把 `index.html` 和 `assets/` 放在同一目录即可运行。直接用浏览器打开 `index.html`，或在项目根目录启动静态 HTTP 服务。运行时无需安装 Node.js 或构建工具。

| 修改内容                                     | 文件位置                          |
| -------------------------------------------- | --------------------------------- |
| 页面骨架、资源加载顺序                       | 根目录的 `index.html`             |
| 启动、会话恢复与事件绑定                     | `js/app.js`、`js/core/session.js` |
| 全局组件、列表筛选、导航、本地存储、对话展示 | `js/core/`                        |
| 模型、智能体、附件解析、文件预览、评测集     | `js/resources/`                   |
| 任务列表、新建、题目明细、模拟执行           | `js/tasks/`                       |
| 评测结果、评分、执行轨迹                     | `js/results/`                     |
| 管理端的专家管理、分发、评分规则和汇总       | `js/reviews/`                     |
| 专家端登录、首页、工作台、打分和提交         | `js/expert/`                      |
| 演示任务生成和导入记录还原                   | `js/demo/`                        |
| 基础变量、通用组件和各页样式                 | `css/`                            |
| 资源目录、题库、专家样例、导入记录           | `data/`                           |
| 第三方代码及其许可                           | `vendor/`                         |

## 预置案例

首次打开时，评测任务和评测结果各显示 3 个真实评分案例，分别来自 DeepResearch Bench、GDPval-AC 和 ResearchRubrics。每个案例包含 1 道题、执行轨迹和原始评分明细。管理员分发题目后，专家即可评审。

`data/imported-runs.js` 提供预置记录。`data/questions.js` 中的模拟题只用于手动新建评测。

## 修改约定

- 为支持直接打开本地文件，页面使用有序的 `defer` 脚本和相对路径。脚本共享作用域。新增脚本时使用明确的业务名称，将私有辅助函数留在模块内部，保留 `js/app.js` 最后加载。
- 列表的列、筛选和操作由业务目录下的列表函数提供，在 `js/core/lists.js` 的 `wbListSpec` 中注册。通用组件集中在 `js/core/ui.js`。
- 样式优先复用 `css/base.css` 的变量和 `css/components.css` 的组件。页面特有规则写在对应的样式文件中。
- `data/imported-runs.js` 是导入工具生成的记录。专家样例 `data/experts.js` 的常量值需保持合法 JSON，供协作服务读取。
- 代码格式由项目根目录的 Prettier 配置统一管理。可在根目录执行 `npx --yes prettier@3.5.3 --check index.html assets` 检查。
