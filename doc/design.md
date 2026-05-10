# 企业内 Vibecoding Web Server 设计文档

## 1. 目标场景

本项目面向一个简化后的企业内部场景：

1. 业务部门用户没有计算机背景。
2. 业务部门用户通过 AI vibecoding 生成一个 Web 应用。
3. 业务部门将应用打包后上传到 MinIO。
4. IT 人员审核代码包。
5. IT 人员在服务器上执行 CLI 命令，将应用安装到指定文件夹路径。
6. 宿主 Server 运行该应用，并通过统一端口暴露访问地址。
7. IT 人员将 URL 发给申请人。

额外约束：

- 不考虑认证。
- 不考虑复杂生命周期。
- Server 不负责业务审批流程。
- Server 不做代码安全扫描，只做格式检查。
- 这套系统不用于承载需要长期维护的核心应用。

## 2. 设计目标

### 2.1 必须满足

1. 所有应用共用宿主 Server 的同一个端口。
2. 应用通过“文件夹路径字符串”决定访问 URL。
3. 安装时，输入不是本地压缩包路径，而是 MinIO 的 `bucket` 和 `objectKey`。
4. 宿主 Server 对包只做格式检查，然后解包、启动、挂载路由。
5. 宿主 Server 提供 CLI 安装命令。
6. 宿主 Server 提供 CLI 删除命令。
7. 不依赖自动扫描目录。
8. 配置至少包含：
   - `port`
   - `dataDir`

### 2.2 仍然保留的底线

虽然这是一个简化系统，但仍然需要：

1. 应用之间隔离。
2. 应用不能直接绑定宿主对外端口。
3. 应用不能直接访问宿主内部状态目录。
4. IT 可以看到安装结果、运行状态、失败原因。

## 3. 核心结论

在这个简化场景下，系统更适合被设计成：

1. 一个长期运行的宿主 Server
2. 一个本地 CLI 工具
3. 一个手工驱动的“安装 / 删除”模型

不再采用：

- 自动扫描目录
- 目录变化自动上线
- 审批流 / 状态机 / 生命周期编排
- 管理 API 认证体系

这能显著降低复杂度，也更符合“IT 审核后手工发布”的实际操作方式。

## 4. 总体架构

系统分为三部分：

1. 宿主层 `host server`
2. CLI 管理工具 `sandbox-webserver`
3. 应用沙箱运行层 `sandbox runtime`

### 4.1 宿主层职责

宿主层是唯一对外监听 `host:port` 的 Web Server，负责：

- 维护已安装应用注册表
- 将 URL 路由到对应应用
- 读取持久化状态
- 管理应用运行实例
- 提供本地状态查询接口给 CLI 使用

### 4.2 CLI 职责

CLI 是唯一的管理入口，负责：

- 从 MinIO 参数构造安装请求
- 校验输入参数
- 触发安装
- 触发删除
- 查询应用列表和状态

### 4.3 沙箱运行层职责

每个应用运行在独立隔离单元中，负责：

- 启动该应用
- 监听私有端口或私有 socket
- 处理宿主转发过来的请求

## 5. 访问模型

### 5.1 路径映射规则

IT 安装应用时，明确传入一个“文件夹路径字符串”，例如：

```text
will/app1
```

则该应用的访问 URL 为：

```text
http://host:port/will/app1
```

如果请求更深路径：

```text
http://host:port/will/app1/api/users
```

则：

- 应用标识为 `will/app1`
- 转发到应用内部的路径为 `/api/users`

### 5.2 路径字符串约束

`folderPath` 必须是逻辑路径，不是任意文件系统路径。

允许：

- `will/app1`
- `team-a/demo-portal`

禁止：

- 绝对路径
- `..`
- 空段
- 重复 `/`
- 非法字符

建议限制字符集为：

```text
[a-zA-Z0-9._-]+
```

每一段都必须满足该规则。

### 5.3 为什么用逻辑路径而不是直接传文件系统路径

如果直接传真实文件系统路径：

- 容易造成路径穿越
- 容易破坏部署目录结构
- 不利于生成稳定 URL

因此 CLI 中的“文件夹路径”应被视为：

- 应用 ID
- URL 前缀
- 逻辑部署路径

而不是宿主上的任意目录位置。

## 6. 安装与删除流程

### 6.1 安装流程

建议 CLI：

```bash
sandbox-webserver install \
  --path will/app1 \
  --bucket vibe-apps \
  --object-key 2026/05/will-app1.tgz
```

处理步骤：

1. CLI 将 `path`、`bucket`、`objectKey` 发给本地宿主服务。
2. 宿主服务使用自身配置的 MinIO 连接信息下载对象。
3. 宿主服务对对象做格式检查。
4. 格式检查通过后，解包到受控目录。
5. 创建或替换该应用的运行实例。
6. 更新注册表。
7. 输出最终访问 URL。

### 6.2 删除流程

建议 CLI：

```bash
sandbox-webserver remove --path will/app1
```

处理步骤：

1. 按 `path` 查找已安装应用。
2. 停止应用运行实例。
3. 删除该应用的路由注册。
4. 删除该应用的部署目录。
5. 删除或清理该应用的数据目录。
6. 更新注册表。

### 6.3 为什么不用自动扫描

你的场景里，IT 是发布动作的控制者。

因此自动扫描反而有副作用：

- 目录一变就自动上线
- 审核后的包与实际运行内容容易不一致
- 删除和回滚行为不明确

CLI 驱动的安装 / 删除模型更简单，也更可控。

## 7. MinIO 集成设计

### 7.1 输入方式

安装命令只接收：

- `bucket`
- `objectKey`
- `path`

不要求 IT 先手工把包下载到本地。

### 7.2 宿主配置

MinIO 访问参数放在宿主配置中，例如：

```yaml
port: 8080
dataDir: /srv/vibe-host/data
rootDir: /srv/vibe-host/apps

minio:
  endpoint: http://minio.internal:9000
  accessKey: xxx
  secretKey: xxx
  region: us-east-1
```

### 7.3 包格式

建议第一版只支持：

- `.tgz`
- `.zip`

建议统一优先支持：

- `.tgz`

原因：

- 结构更稳定
- 在 Linux 服务器上处理更自然

## 8. “只做格式检查”的定义

这里需要把“格式检查”边界写清楚。

宿主 Server 只做以下检查：

1. 对象存在且可下载
2. 文件扩展名合法
3. 文件大小在限制内
4. 压缩包可正常解压
5. 解压后目录结构合法
6. 不存在路径穿越条目
7. 存在必需文件
8. `package.json` 格式正确
9. 存在约定的启动入口信息

宿主 Server 不做以下事情：

1. 不审核业务逻辑
2. 不扫描恶意代码
3. 不判断代码质量
4. 不判断第三方依赖是否安全
5. 不判断页面是否符合业务规范

这意味着：

- IT 审核仍然是主防线
- Server 只是部署执行器，不是安全审查平台

### 8.1 推荐的最小包结构

建议压缩包解压后得到单一根目录，例如：

```text
app/
  package.json
  server.js
  public/
```

建议 `package.json` 中显式声明：

```json
{
  "name": "app1",
  "sandboxSite": {
    "entry": "server.js"
  }
}
```

### 8.2 启动协议

应用启动时必须支持：

- `PORT`
- `HOST`
- `SITE_BASE_PATH`
- `SITE_DATA_DIR`

例如：

- `PORT=3000`
- `HOST=0.0.0.0`
- `SITE_BASE_PATH=/will/app1`
- `SITE_DATA_DIR=/sandbox/data`

## 9. 隔离设计

虽然不考虑认证和生命周期，但“应用隔离”仍然建议保留。

## 9.1 推荐做法

每个应用运行在独立容器中。

推荐：

- Docker rootless
- 或 Podman rootless

不推荐：

- 宿主直接 `require()` 用户提交的代码
- 宿主内与主进程同权限运行裸 Node 应用

### 9.2 文件隔离

每个应用只挂载：

1. 当前应用的解包目录
2. 当前应用的私有数据目录

禁止挂载：

- 整个 `rootDir`
- 宿主 `dataDir/host`
- 其他应用的数据目录

### 9.3 网络隔离

所有应用共用宿主对外端口，但应用本身不能占用该端口。

方案：

1. 每个应用只监听容器内端口
2. 宿主统一反向代理
3. 默认不开放应用主动访问外网

### 9.4 资源隔离

考虑到这是非核心应用托管平台，建议默认限制：

- Memory: `256MB` 或 `512MB`
- CPU: `0.5` 或 `1`
- PIDs: `64`

这样可以防止某个 AI 生成应用异常占满宿主资源。

## 10. 数据目录设计

`dataDir` 必须保留。

建议结构：

```text
dataDir/
  host/
    registry.json
    logs/
  apps/
    will__app1/
      bundle/
      data/
      logs/
    team-a__demo-portal/
      bundle/
      data/
      logs/
```

说明：

- `registry.json` 保存已安装应用信息
- `bundle/` 保存解包后的应用文件
- `data/` 保存应用私有运行数据
- `logs/` 保存应用日志

## 11. 注册表模型

因为不做复杂生命周期，所以注册表可以很简单。

每个应用只需要保存：

- `path`
- `bucket`
- `objectKey`
- `installedAt`
- `status`
- `url`
- `entry`

`status` 建议只保留：

- `running`
- `failed`
- `stopped`

不需要引入：

- `draft`
- `approved`
- `retired`

## 12. 宿主配置

最小配置建议如下：

```yaml
port: 8080
dataDir: /srv/vibe-host/data
rootDir: /srv/vibe-host/apps

minio:
  endpoint: http://minio.internal:9000
  accessKey: xxx
  secretKey: xxx
  bucketDefaultRegion: us-east-1

runtime:
  engine: docker
  defaultMemory: 512m
  defaultCpu: 1
  outboundNetwork: deny
```

说明：

- `port`：宿主唯一对外端口
- `dataDir`：宿主和应用状态目录
- `rootDir`：应用受控部署目录

## 13. CLI 设计

### 13.1 推荐命令

```bash
sandbox-webserver start --config /etc/sandbox-webserver/config.yaml
sandbox-webserver install --path will/app1 --bucket vibe-apps --object-key 2026/05/will-app1.tgz
sandbox-webserver remove --path will/app1
sandbox-webserver list
sandbox-webserver status --path will/app1
```

### 13.2 各命令职责

- `start`：启动宿主服务
- `install`：从 MinIO 下载并安装应用
- `remove`：删除指定路径应用
- `list`：列出已安装应用
- `status`：查询指定应用状态

### 13.3 为什么仍建议保留 `list` 和 `status`

即使不做生命周期，也需要最基本的可用性支撑：

- IT 要确认当前有哪些应用
- IT 要确认某个应用是否成功启动
- IT 要能拿到最终访问地址

## 14. 安全性审核

结合你现在的简化场景，这个方案的安全性可以接受，但边界必须说清楚。

### 14.1 安全上的优点

1. 不自动扫描目录，减少误上线风险。
2. 安装动作由 IT 手工触发，控制面更简单。
3. 所有应用共用统一端口，外部暴露面较小。
4. 如果使用容器隔离，应用间横向影响会明显降低。
5. `path`、`bucket`、`objectKey` 都是显式输入，审计更容易。

### 14.2 安全上的不足

1. 不做认证，意味着这套系统只能部署在受控内网或仅 IT 可访问环境。
2. 不做代码扫描，AI 生成代码仍可能包含危险逻辑。
3. 如果允许应用访问公网，仍存在数据外传风险。
4. 如果不用容器隔离，只靠 Node 子进程，隔离强度不足。

### 14.3 适用结论

这个方案适合：

- 企业内部低到中风险工具
- 临时性或轻量业务应用
- IT 可控的受限环境

这个方案不适合：

- 核心业务系统
- 强合规系统
- 涉及高敏感数据的系统

## 15. 可用性审核

### 15.1 可用性上的优点

1. 发布动作简单，IT 只需要执行一条安装命令。
2. 删除动作简单，IT 只需要按路径删除。
3. 不依赖自动扫描，行为可预测。
4. URL 直接由路径决定，便于沟通。

### 15.2 可用性上的风险

1. 如果 AI 生成应用不遵守启动协议，安装后会失败。
2. 如果应用不支持 base path，会出现静态资源路径错误或跳转错误。
3. 如果包格式不统一，IT 排障成本会上升。

### 15.3 对可用性的建议

为了让可用性稳定，必须给业务部门或 AI 一个固定模板，至少约束：

1. 固定压缩包结构
2. 固定 `package.json` 字段
3. 固定入口文件声明
4. 固定 base path 适配方式
5. 固定健康检查路径

否则系统本身很轻，但问题会转移到“每个 AI 生成项目都不一样”。

## 16. 易用性审核

### 16.1 对 IT 的易用性

对 IT 而言，这个版本明显更易用：

- 不需要看目录变化
- 不需要维护审批状态机
- 不需要理解复杂平台概念
- 只要会执行 `install` 和 `remove`

### 16.2 对业务部门的易用性

对业务部门而言，易用性的关键不在 Server，而在交付标准是否简单。

如果业务部门只需要提供：

- 一个固定格式的压缩包
- 一个希望使用的路径名

那么易用性是可以接受的。

如果业务部门还要自己处理：

- 路由前缀
- 入口文件
- 环境变量
- 依赖问题

那“无技术背景”这个前提就不成立了。

### 16.3 最重要的易用性建议

不要让业务部门自由生成任意 Node/Express 工程后直接提交。

应该提供一个非常明确的“AI 提示词模板 + 工程模板”，要求 AI 生成的项目天然满足：

1. 支持 `SITE_BASE_PATH`
2. 支持 `PORT`
3. 使用固定入口
4. 输出固定压缩包结构

这比在 Server 端继续增加兼容逻辑更有效。

## 17. 推荐结论

在你现在给出的简化约束下，推荐方案如下：

1. 宿主 Server 长期运行并监听单一端口。
2. 应用不通过自动扫描发现，而通过 CLI 安装。
3. 安装输入使用 `path + bucket + objectKey`。
4. Server 仅做格式检查，不承担代码审查职责。
5. 每个应用运行在独立容器中，保留基本隔离。
6. 提供 `install`、`remove`、`list`、`status` 四个核心 CLI 命令。

这是一个复杂度明显更低、也更贴近 IT 手工运营方式的方案。

但需要明确：

- 它是“轻量内部托管工具”
- 不是“高安全应用平台”
- 不是“完整应用发布系统”

## 18. 实现前仍需确认的点

1. 压缩包统一采用 `.tgz` 还是同时支持 `.zip`？
2. 删除应用时，是否连 `dataDir/apps/<id>/data` 一起删除？
3. MinIO 凭据是写本地配置，还是读取环境变量？
4. 是否强制所有应用都从固定模板生成？
5. 是否默认禁止应用访问公网？

这 5 个点定下来后，就可以进入实现设计和 CLI 细化阶段。
